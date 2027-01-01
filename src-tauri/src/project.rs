mod recent;

use recent::RecentProjects;
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    hash::{BuildHasher, RandomState},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        LazyLock, Mutex,
    },
};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::{atomic_write::write_staged, has_extension};

// Match the ZIP32 representation in src/project/archive.ts.
const MAX_PROJECT_BYTES: u64 = u32::MAX as u64 - 1;
const PROJECT_TOKEN: &str = "x-pixel-project-token";
// Stable IPC error code. Ordinary I/O failures remain retryable.
const PROJECT_CHANGED: &str = "PROJECT_CHANGED";
static NEXT_ID: AtomicU64 = AtomicU64::new(1);
// Distinguish process-local handles even after restarting with the same profile.
static SESSION: LazyLock<RandomState> = LazyLock::new(RandomState::new);

#[cfg(windows)]
type FileId = (u32, u32, u32);

#[cfg(windows)]
fn file_info(
    file: &File,
) -> io::Result<windows_sys::Win32::Storage::FileSystem::BY_HANDLE_FILE_INFORMATION> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };

    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the borrowed file remains open and info is writable for the call.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(info)
}

#[cfg(windows)]
fn file_id(file: &File) -> io::Result<FileId> {
    let info = file_info(file)?;
    Ok((
        info.dwVolumeSerialNumber,
        info.nFileIndexHigh,
        info.nFileIndexLow,
    ))
}

#[cfg(unix)]
type FileId = (u64, u64, Option<std::time::SystemTime>);

#[cfg(unix)]
fn file_id(file: &File) -> io::Result<FileId> {
    use std::os::unix::fs::MetadataExt;
    let info = file.metadata()?;
    Ok((info.dev(), info.ino(), info.created().ok()))
}

struct FileVersion {
    id: FileId,
    len: u64,
    digest: [u8; 32],
}

impl FileVersion {
    fn capture(file: &File, bytes: &[u8]) -> io::Result<Self> {
        Ok(Self {
            id: file_id(file)?,
            len: bytes.len() as u64,
            digest: Sha256::digest(bytes).into(),
        })
    }

    fn matches(&self, path: &Path) -> io::Result<bool> {
        match self.matches_existing(path) {
            Err(e)
                if matches!(
                    e.kind(),
                    io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
                ) =>
            {
                Ok(false)
            }
            result => result,
        }
    }

    fn matches_existing(&self, path: &Path) -> io::Result<bool> {
        let info = path.symlink_metadata()?;
        if !info.is_file() || info.len() != self.len {
            return Ok(false);
        }
        let mut options = File::options();
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;
            // Deny competing writes and moves while hashing the current contents.
            options.share_mode(FILE_SHARE_READ);
        }
        let file = options.read(true).open(path)?;
        if file_id(&file)? != self.id {
            return Ok(false);
        }
        let mut reader = file.take(self.len + 1);
        let mut digest = Sha256::new();
        let mut buf = [0; 64 * 1024];
        loop {
            let n = reader.read(&mut buf)?;
            if n == 0 {
                break;
            }
            digest.update(&buf[..n]);
        }
        if reader.limit() != 1 || digest.finalize()[..] != self.digest {
            return Ok(false);
        }
        #[cfg(unix)]
        {
            // A Unix rename can replace the path while our handle still reads the old file.
            use std::os::unix::fs::MetadataExt;
            let stamp = |m: &std::fs::Metadata| (m.dev(), m.ino(), m.ctime(), m.ctime_nsec());
            if stamp(&path.symlink_metadata()?) != stamp(&info) {
                return Ok(false);
            }
        }
        Ok(true)
    }
}

struct Grant {
    token: String,
    path: PathBuf,
    // A conflicting grant stays invalid even if the original file later reappears.
    version: Option<FileVersion>,
    allow_autosave: bool,
}

impl Grant {
    fn overwrite(&mut self, bytes: &[u8]) -> Result<(), String> {
        let previous = self.version.as_ref().ok_or(PROJECT_CHANGED)?;
        match write_project(&self.path, bytes, Some(previous)) {
            Ok(next) => self.version = Some(next),
            Err(error) => {
                if error == PROJECT_CHANGED {
                    self.version = None;
                }
                return Err(error);
            }
        }
        self.allow_autosave = true;
        Ok(())
    }
}

enum SaveTarget<'a> {
    Current(&'a str),
    SaveAs(Option<FilePath>),
}

#[derive(Default)]
struct Grants {
    active: Option<Grant>,
    candidate: Option<Grant>,
    recent: RecentProjects,
}

impl Grants {
    fn open(&mut self, selection: Option<FilePath>) -> Result<Vec<u8>, String> {
        self.candidate = None;
        let Some(file) = selection else {
            return Ok(Vec::new());
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        check_path(&path)?;
        let (file, len) = read_project(&path)?;
        self.stage(path, file, len)
    }

    fn open_recent(&mut self, id: &str) -> Result<Vec<u8>, String> {
        self.candidate = None;
        let path = self.recent.resolve(id)?;
        check_path(&path)?;
        let file = recent::open_file(&path).map_err(|_| {
            "无法访问最近项目，文件可能已移走或路径含有链接，请使用“打开项目”重新选择"
        })?;
        let (file, len) = checked_project(file)?;
        self.stage(path, file, len)
    }

    fn stage(&mut self, path: PathBuf, file: File, len: u64) -> Result<Vec<u8>, String> {
        let token = new_id();
        let header = serde_json::to_vec(&metadata(&path, &token)).map_err(|e| e.to_string())?;
        let offset = 4 + header.len();
        // Leave room to detect growth without reallocating the entire IPC payload.
        let capacity = usize::try_from(len + 1)
            .ok()
            .and_then(|size| offset.checked_add(size))
            .ok_or("当前平台无法读取此大小的项目")?;
        let mut response = Vec::new();
        response
            .try_reserve_exact(capacity)
            .map_err(|_| "读取项目时内存不足")?;
        response.extend_from_slice(&(header.len() as u32).to_le_bytes());
        response.extend_from_slice(&header);
        (&file)
            .take(len + 1)
            .read_to_end(&mut response)
            .map_err(|e| format!("读取项目失败：{e}"))?;
        if (response.len() - offset) as u64 != len {
            return Err("读取时项目文件已变化，请重新打开".into());
        }
        let version = FileVersion::capture(&file, &response[offset..])
            .map_err(|e| format!("无法读取项目：{e}"))?;
        self.candidate = Some(Grant {
            token,
            path,
            version: Some(version),
            allow_autosave: false,
        });
        Ok(response)
    }

    fn activate(&mut self, token: Option<&str>, writable: Option<bool>) -> Result<(), String> {
        let Some(token) = token else {
            self.active = None;
            self.candidate = None;
            return Ok(());
        };
        // Only the latest open, after frontend validation, can become current.
        let mut grant = self
            .candidate
            .take_if(|grant| grant.token == token)
            .ok_or("项目打开凭据已失效，请重新打开")?;
        grant.allow_autosave = writable == Some(true);
        self.active = Some(grant);
        self.remember_active();
        Ok(())
    }

    fn remember_active(&mut self) {
        if let Some(grant) = &self.active {
            self.recent.remember(&grant.path);
        }
    }

    fn current(&mut self, token: &str) -> Result<&mut Grant, String> {
        self.active
            .as_mut()
            .filter(|grant| grant.token == token)
            .ok_or_else(|| "项目保存凭据已失效，请使用另存为".into())
    }

    fn autosave(&mut self, token: Option<&str>, bytes: &[u8]) -> Result<(), String> {
        let grant = self.current(token.ok_or("缺少项目保存凭据")?)?;
        if !grant.allow_autosave {
            return Err("请先手动保存此项目".into());
        }
        grant.overwrite(bytes)
    }

    fn save(
        &mut self,
        target: SaveTarget<'_>,
        bytes: &[u8],
    ) -> Result<Option<serde_json::Value>, String> {
        let grant = match target {
            SaveTarget::Current(token) => {
                let grant = self.current(token)?;
                grant.overwrite(bytes)?;
                grant
            }
            SaveTarget::SaveAs(Some(file)) => {
                let path = file.into_path().map_err(|e| e.to_string())?;
                let version = write_project(&path, bytes, None)?;
                self.active.insert(Grant {
                    token: new_id(),
                    path,
                    version: Some(version),
                    allow_autosave: true,
                })
            }
            SaveTarget::SaveAs(None) => return Ok(None),
        };
        let result = metadata(&grant.path, &grant.token);
        self.candidate = None;
        self.remember_active();
        Ok(Some(result))
    }
}

pub struct ProjectAccess(Mutex<Grants>);

impl ProjectAccess {
    pub fn for_profile(profile: Option<PathBuf>) -> Self {
        Self(Mutex::new(Grants {
            recent: profile.map(RecentProjects::load).unwrap_or_default(),
            ..Grants::default()
        }))
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Grants>, String> {
        self.0.lock().map_err(|_| "项目操作状态不可用".into())
    }
}

fn new_id() -> String {
    let n = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    format!("{:016x}-{n}", SESSION.hash_one(n))
}

fn check_window(window: &tauri::Window) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("此窗口无项目文件访问权限".into())
    }
}

fn check_path(path: &Path) -> Result<(), String> {
    if !has_extension(path, &["pixproj"]) {
        return Err("请使用 .pixproj 项目文件扩展名".into());
    }
    Ok(())
}

fn metadata(path: &Path, token: &str) -> serde_json::Value {
    serde_json::json!({
        "name": path.file_name().unwrap_or_default().to_string_lossy(),
        "token": token,
    })
}

fn read_project(path: &Path) -> Result<(File, u64), String> {
    if !path.is_file() {
        return Err("请选择普通项目文件".into());
    }
    let file = File::open(path).map_err(|e| format!("无法打开项目：{e}"))?;
    checked_project(file)
}

fn checked_project(file: File) -> Result<(File, u64), String> {
    let info = file.metadata().map_err(|e| format!("无法读取项目：{e}"))?;
    if !info.is_file() {
        return Err("请选择普通项目文件".into());
    }
    check_size(info.len())?;
    Ok((file, info.len()))
}

fn check_size(len: u64) -> Result<(), String> {
    if len == 0 {
        return Err("项目文件为空".into());
    }
    if len > MAX_PROJECT_BYTES {
        return Err("项目文件超过 ZIP32 格式容量".into());
    }
    Ok(())
}

fn project_bytes(body: &InvokeBody) -> Result<&[u8], String> {
    let InvokeBody::Raw(bytes) = body else {
        return Err("无效的项目数据".into());
    };
    check_size(bytes.len() as u64)?;
    // archive.ts emits single-volume ZIPs without a comment. Reject a truncated
    // transfer before replacing the original, without parsing the manifest twice.
    if !bytes.starts_with(b"PK\x03\x04")
        || !bytes
            .last_chunk::<22>()
            .is_some_and(|end| end.starts_with(b"PK\x05\x06"))
    {
        return Err("项目 ZIP 文件头或结束记录无效".into());
    }
    Ok(bytes)
}

fn project_token<'a>(request: &'a Request<'_>) -> Result<Option<&'a str>, String> {
    request
        .headers()
        .get(PROJECT_TOKEN)
        .map(|value| value.to_str().map_err(|_| "项目保存凭据无效".into()))
        .transpose()
}

fn write_project(
    path: &Path,
    bytes: &[u8],
    previous: Option<&FileVersion>,
) -> Result<FileVersion, String> {
    check_path(path)?;
    let result = write_staged(
        path,
        "项目",
        |file| file.write_all(bytes),
        |staged| {
            // Never reopen the path to establish a new grant after rename: another
            // process might already have replaced the file we just wrote.
            let next = FileVersion::capture(staged, bytes)?;
            if let Some(previous) = previous {
                if !previous.matches(path)? {
                    return Ok(None);
                }
            }
            Ok(Some(next))
        },
    );
    result
        .map_err(|e| project_write_error(path, previous, e))?
        .ok_or_else(|| PROJECT_CHANGED.into())
}

fn project_write_error(path: &Path, previous: Option<&FileVersion>, e: io::Error) -> String {
    // Staging can fail before the pre-rename check runs. Only a confirmed change
    // revokes the grant; an unreadable or locked target remains retryable.
    if previous.is_some_and(|version| matches!(version.matches(path), Ok(false))) {
        return PROJECT_CHANGED.into();
    }
    format!("保存项目失败：{e}")
}

#[tauri::command]
pub async fn open_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
) -> Result<Response, String> {
    check_window(&window)?;
    // Ignore the legacy currentToken argument. Opening cannot change the active grant.
    let file = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("打开 Pixel Studio 项目")
        .add_filter("Pixel Studio 项目", &["pixproj"])
        .blocking_pick_file();
    access.lock()?.open(file).map(Response::new)
}

#[tauri::command]
pub async fn list_recent_projects(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
) -> Result<Vec<serde_json::Value>, String> {
    check_window(&window)?;
    Ok(access.lock()?.recent.list())
}

#[tauri::command]
pub async fn open_recent_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
    id: String,
) -> Result<Response, String> {
    check_window(&window)?;
    access.lock()?.open_recent(&id).map(Response::new)
}

#[tauri::command]
pub async fn activate_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
    token: Option<String>,
    writable: Option<bool>,
) -> Result<(), String> {
    check_window(&window)?;
    access.lock()?.activate(token.as_deref(), writable)
}

#[tauri::command]
pub async fn autosave_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
    request: Request<'_>,
) -> Result<(), String> {
    check_window(&window)?;
    let bytes = project_bytes(request.body())?;
    let token = project_token(&request)?;
    // Hold the same lock as manual save and activation through the atomic rename.
    access.lock()?.autosave(token, bytes)
}

#[tauri::command]
pub async fn save_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
    request: Request<'_>,
) -> Result<Option<serde_json::Value>, String> {
    check_window(&window)?;
    let bytes = project_bytes(request.body())?;
    let target = match project_token(&request)? {
        Some(token) => SaveTarget::Current(token),
        None => SaveTarget::SaveAs(
            window
                .dialog()
                .file()
                .set_parent(&window)
                .set_title("保存 Pixel Studio 项目")
                .set_file_name("Pixel Studio.pixproj")
                .add_filter("Pixel Studio 项目", &["pixproj"])
                .blocking_save_file(),
        ),
    };
    access.lock()?.save(target, bytes)
}

#[cfg(test)]
mod tests {
    use super::SaveTarget::{Current, SaveAs};
    use super::*;
    use crate::atomic_write::{atomic_write, test_support::TestDirectory};
    use std::fs;

    // ZIP STORE containing project.json = {}. Manifest validation belongs to the frontend.
    const ZIP: &[u8] = b"PK\x03\x04\x14\0\0\0\0\0\0\0!\0C\xbf\xa6\xa3\x02\0\0\0\x02\0\0\0\x0c\0\0\0project.json{}\
        PK\x01\x02\x14\0\x14\0\0\0\0\0\0\0!\0C\xbf\xa6\xa3\x02\0\0\0\x02\0\0\0\x0c\0\0\0\0\0\0\0\0\0\0\0\x80\x01\0\0\0\0project.json\
        PK\x05\x06\0\0\0\0\x01\0\x01\0:\0\0\0,\0\0\0\0\0";

    fn open(grants: &mut Grants, path: &Path) -> String {
        let response = grants.open(Some(FilePath::Path(path.to_owned()))).unwrap();
        response_token(response, path)
    }

    fn response_token(response: Vec<u8>, path: &Path) -> String {
        let len = u32::from_le_bytes(response[..4].try_into().unwrap()) as usize;
        let header: serde_json::Value = serde_json::from_slice(&response[4..4 + len]).unwrap();
        assert_eq!(header["name"], path.file_name().unwrap().to_str().unwrap());
        assert_eq!(&response[4 + len..], fs::read(path).unwrap());
        header["token"].as_str().unwrap().into()
    }

    fn deny_writes(grants: &mut Grants, token: &str) {
        assert!(grants.autosave(Some(token), ZIP).is_err());
        assert!(grants.save(Current(token), ZIP).is_err());
    }

    fn assert_conflict(grants: &mut Grants, token: &str) {
        let expected = "PROJECT_CHANGED";
        let auto = grants.autosave(Some(token), ZIP);
        let manual = grants.save(Current(token), ZIP);
        assert_eq!(auto.unwrap_err(), expected);
        assert_eq!(manual.unwrap_err(), expected);
    }

    #[test]
    fn recent_projects_change_only_after_activation_or_manual_save() {
        let profile = TestDirectory::create();
        let dir = TestDirectory::create();
        let path = dir.0.join("原图 项目.PIXPROJ");
        let other = dir.0.join("other.pixproj");
        fs::write(&path, ZIP).unwrap();
        let access = ProjectAccess::for_profile(Some(profile.0.clone()));
        let mut grants = access.lock().unwrap();
        let token = open(&mut grants, &path);
        assert!(grants.activate(Some("wrong"), None).is_err());
        assert!(grants.recent.list().is_empty());
        assert_eq!(fs::read_dir(&profile.0).unwrap().count(), 0);
        grants.activate(Some(&token), Some(true)).unwrap();
        let first = grants.recent.list();
        let id = first[0]["id"].as_str().unwrap();
        assert_eq!(
            first,
            [serde_json::json!({"id": id, "name": "原图 项目.PIXPROJ"})]
        );
        assert_ne!(id, token);
        let index = fs::read_dir(&profile.0)
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        assert_eq!(
            fs::read(&index).unwrap(),
            serde_json::to_vec(&[&path]).unwrap()
        );

        fs::remove_file(&index).unwrap();
        grants.autosave(Some(&token), ZIP).unwrap();
        assert!(grants.save(SaveAs(None), ZIP).unwrap().is_none());
        assert!(grants
            .save(SaveAs(Some(FilePath::Path(dir.0.join("bad.exe")))), ZIP)
            .is_err());
        assert!(!index.exists());
        grants.save(Current(&token), ZIP).unwrap();
        assert_eq!(grants.recent.list(), first);
        assert!(index.exists());
        grants
            .save(SaveAs(Some(FilePath::Path(other.clone()))), ZIP)
            .unwrap();
        grants.activate(None, None).unwrap();
        assert_eq!(grants.recent.list()[1], first[0]);
        assert_eq!(
            fs::read(&index).unwrap(),
            serde_json::to_vec(&[&other, &path]).unwrap()
        );
        assert_eq!(fs::read_dir(&profile.0).unwrap().count(), 1);
        assert!(ProjectAccess::for_profile(Some(dir.0.clone()))
            .lock()
            .unwrap()
            .recent
            .list()
            .is_empty());
    }

    #[test]
    fn recent_reopen_requires_a_fresh_candidate_and_keeps_current_until_activation() {
        let profile = TestDirectory::create();
        let dir = TestDirectory::create();
        let path = dir.0.join("old.pixproj");
        let other = dir.0.join("current.pixproj");
        let start = || ProjectAccess::for_profile(Some(profile.0.clone()));
        let (previous_token, previous_id) = {
            let access = start();
            let mut grants = access.lock().unwrap();
            let saved = grants
                .save(SaveAs(Some(FilePath::Path(path.clone()))), ZIP)
                .unwrap()
                .unwrap();
            (
                saved["token"].as_str().unwrap().to_owned(),
                grants.recent.list()[0]["id"].as_str().unwrap().to_owned(),
            )
        };
        fs::remove_file(&path).unwrap();
        let access = start();
        let mut grants = access.lock().unwrap();
        let id = grants.recent.list()[0]["id"].as_str().unwrap().to_owned();
        assert_ne!(id, previous_id);
        let saved = grants
            .save(SaveAs(Some(FilePath::Path(other.clone()))), ZIP)
            .unwrap()
            .unwrap();
        let current = saved["token"].as_str().unwrap();
        let before = grants.recent.list();
        assert!(grants.open_recent(&id).is_err());
        fs::write(&path, b"replaced").unwrap();
        for invalid in [
            previous_id.as_str(),
            &previous_token,
            current,
            path.to_str().unwrap(),
        ] {
            assert!(grants.open_recent(invalid).is_err());
        }
        let pending = response_token(grants.open_recent(&id).unwrap(), &path);
        assert_ne!(pending, previous_token);
        deny_writes(&mut grants, &id);
        deny_writes(&mut grants, &pending);
        let next = response_token(grants.open_recent(&id).unwrap(), &path);
        assert_ne!(pending, next);
        assert!(grants.activate(Some(&pending), Some(true)).is_err());
        assert_eq!(grants.recent.list(), before);
        grants.autosave(Some(current), b"current").unwrap();
        assert_eq!(fs::read(&other).unwrap(), b"current");
        grants.activate(Some(&next), Some(false)).unwrap();
        assert_eq!(grants.recent.list(), [before[1].clone(), before[0].clone()]);
        deny_writes(&mut grants, current);
        assert!(grants.autosave(Some(&next), ZIP).is_err());
        grants.save(Current(&next), ZIP).unwrap();
        assert_eq!(fs::read(&path).unwrap(), ZIP);
    }

    #[test]
    fn recent_reopen_rechecks_file_type_size_and_links_before_reading() {
        let dir = TestDirectory::create();
        let path = dir.0.join("changed.pixproj");
        let original = dir.0.join("original.bin");
        let mut grants = Grants::default();
        grants.recent.remember(&path);
        let entries = grants.recent.list();
        let id = entries[0]["id"].as_str().unwrap();
        fs::create_dir(&path).unwrap();
        assert!(grants.open_recent(id).is_err());
        fs::remove_dir(&path).unwrap();
        fs::write(&path, []).unwrap();
        assert!(grants.open_recent(id).unwrap_err().contains("为空"));
        fs::remove_file(&path).unwrap();
        fs::write(&original, b"unrelated").unwrap();
        fs::hard_link(&original, &path).unwrap();
        assert!(grants.open_recent(id).is_err());
        assert!(grants.candidate.is_none());
        assert_eq!(fs::read(&original).unwrap(), b"unrelated");
    }

    #[test]
    fn unavailable_recent_index_does_not_break_open_save_or_autosave() {
        let dir = TestDirectory::create();
        let blocked = dir.0.join("blocked");
        fs::write(&blocked, b"file").unwrap();
        let access = ProjectAccess::for_profile(Some(blocked.clone()));
        let mut grants = access.lock().unwrap();
        let path = dir.0.join("new.pixproj");
        fs::write(&path, b"old").unwrap();
        let token = open(&mut grants, &path);
        grants.activate(Some(&token), None).unwrap();
        grants.save(Current(&token), ZIP).unwrap();
        grants.autosave(Some(&token), b"new").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(fs::read(&blocked).unwrap(), b"file");
        assert_eq!(grants.recent.list().len(), 1);
    }

    #[test]
    fn external_replacement_invalidates_the_opened_file_even_with_identical_bytes() {
        for replacement in [b"other", b"first"] {
            let dir = TestDirectory::create();
            let path = dir.0.join("current.pixproj");
            let moved = dir.0.join("moved.pixproj");
            fs::write(&path, b"first").unwrap();
            let mut grants = Grants::default();
            let token = open(&mut grants, &path);
            // The file can change during frontend validation, before activation.
            fs::rename(&path, &moved).unwrap();
            fs::write(&path, replacement).unwrap();
            grants.activate(Some(&token), Some(true)).unwrap();
            assert_conflict(&mut grants, &token);
            assert_eq!(fs::read(&path).unwrap(), replacement);
            assert_eq!(fs::read(&moved).unwrap(), b"first");
            assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 2);
        }
    }

    #[test]
    fn a_conflict_revokes_the_grant_even_after_the_original_returns() {
        let dir = TestDirectory::create();
        let path = dir.0.join("current.pixproj");
        let moved = dir.0.join("moved.pixproj");
        fs::write(&path, b"original").unwrap();
        let mut grants = Grants::default();
        let token = open(&mut grants, &path);
        grants.activate(Some(&token), Some(true)).unwrap();
        fs::rename(&path, &moved).unwrap();
        assert_eq!(
            grants.save(Current(&token), ZIP).unwrap_err(),
            PROJECT_CHANGED
        );
        fs::rename(&moved, &path).unwrap();
        assert_conflict(&mut grants, &token);
        assert_eq!(fs::read(&path).unwrap(), b"original");
        let reopened = open(&mut grants, &path);
        grants.activate(Some(&reopened), Some(true)).unwrap();
        grants.autosave(Some(&reopened), ZIP).unwrap();
        assert_eq!(fs::read(&path).unwrap(), ZIP);
    }

    #[test]
    fn external_in_place_edit_with_same_size_and_timestamp_requires_save_as() {
        let dir = TestDirectory::create();
        let path = dir.0.join("current.pixproj");
        let save_as = || SaveAs(Some(FilePath::Path(path.clone())));
        let mut grants = Grants::default();
        let mut edited = vec![0; 128 * 1024 + 1];
        let first = grants.save(save_as(), &edited).unwrap().unwrap();
        let token = first["token"].as_str().unwrap();
        let modified = fs::metadata(&path).unwrap().modified().unwrap();
        // Flip only the final byte, past the first two digest buffers.
        *edited.last_mut().unwrap() ^= 1;
        fs::write(&path, &edited).unwrap();
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(modified)
            .unwrap();
        assert_conflict(&mut grants, token);
        assert_eq!(fs::read(&path).unwrap(), edited);
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);

        let saved = grants.save(save_as(), ZIP).unwrap().unwrap();
        assert_ne!(first["token"], saved["token"]);
        assert_eq!(fs::read(&path).unwrap(), ZIP);
        grants.autosave(saved["token"].as_str(), ZIP).unwrap();
    }

    #[test]
    fn external_removal_after_successive_saves_does_not_recreate_the_project() {
        let dir = TestDirectory::create();
        let path = dir.0.join("current.pixproj");
        fs::write(&path, b"opened").unwrap();
        let mut grants = Grants::default();
        let token = open(&mut grants, &path);
        grants.activate(Some(&token), Some(true)).unwrap();
        grants.autosave(Some(&token), b"auto").unwrap();
        grants.save(Current(&token), b"manual").unwrap();
        grants.autosave(Some(&token), ZIP).unwrap();
        assert_eq!(fs::read(&path).unwrap(), ZIP);
        fs::remove_file(&path).unwrap();
        assert_conflict(&mut grants, &token);
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 0);
    }

    #[test]
    fn staging_failure_does_not_mask_a_missing_or_modified_project() {
        let dir = TestDirectory::create();
        let path = dir.0.join("current.pixproj");
        fs::write(&path, b"original").unwrap();
        let version = FileVersion::capture(&File::open(&path).unwrap(), b"original").unwrap();
        let fail = |kind, previous| {
            let error = write_staged(
                &path,
                "项目",
                |file| {
                    file.write_all(b"partial")?;
                    Err(io::Error::from(kind))
                },
                |_| -> io::Result<Option<()>> { panic!("unexpected pre-replace check") },
            )
            .unwrap_err();
            project_write_error(&path, previous, error)
        };
        for kind in [io::ErrorKind::StorageFull, io::ErrorKind::PermissionDenied] {
            fs::write(&path, b"original").unwrap();
            assert!(fail(kind, Some(&version)).starts_with("保存项目失败："));
            fs::write(&path, b"external").unwrap();
            assert_eq!(fail(kind, Some(&version)), PROJECT_CHANGED);
            assert_eq!(fs::read(&path).unwrap(), b"external");
            let moved = dir.0.join("moved.pixproj");
            fs::rename(&path, &moved).unwrap();
            assert_eq!(fail(kind, Some(&version)), PROJECT_CHANGED);
            assert!(fail(kind, None).starts_with("保存项目失败："));
            assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
            fs::rename(moved, &path).unwrap();
        }
    }

    #[test]
    fn moving_the_parent_directory_is_a_conflict_only_for_an_existing_grant() {
        let dir = TestDirectory::create();
        let parent = dir.0.join("before");
        let moved = dir.0.join("after");
        fs::create_dir(&parent).unwrap();
        let path = parent.join("current.pixproj");
        fs::write(&path, b"original").unwrap();
        let mut grants = Grants::default();
        let token = open(&mut grants, &path);
        grants.activate(Some(&token), Some(true)).unwrap();
        fs::rename(&parent, &moved).unwrap();
        assert_conflict(&mut grants, &token);
        let error = grants
            .save(SaveAs(Some(FilePath::Path(path))), ZIP)
            .unwrap_err();
        assert!(error.starts_with("保存项目失败："));
        assert_eq!(
            fs::read(moved.join("current.pixproj")).unwrap(),
            b"original"
        );
    }

    #[test]
    fn replacement_overwrites_bytes_without_a_leftover_temporary_file() {
        let dir = TestDirectory::create();
        let destination = dir.0.join("原图 项目.PIXPROJ");
        assert!(check_path(&destination).is_ok());
        atomic_write(&destination, b"old payload", "项目").unwrap();
        atomic_write(&destination, b"new", "项目").unwrap();
        assert_eq!(fs::read(&destination).unwrap(), b"new");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }

    #[test]
    fn failed_replace_keeps_the_destination_and_cleans_the_staged_file() {
        let dir = TestDirectory::create();
        let destination = dir.0.join("directory.pixproj");
        fs::create_dir(&destination).unwrap();
        let marker = destination.join("sentinel");
        fs::write(&marker, b"original").unwrap();
        assert!(atomic_write(&destination, b"replacement", "项目").is_err());
        assert_eq!(fs::read(&marker).unwrap(), b"original");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }

    #[test]
    fn opening_only_stages_a_candidate_and_failure_or_cancel_preserves_current() {
        let dir = TestDirectory::create();
        let path = dir.0.join("当前.pixproj");
        let invalid = dir.0.join("invalid.pixproj");
        fs::write(&path, b"original").unwrap();
        fs::write(&invalid, b"malformed").unwrap();
        let mut grants = Grants::default();
        let current = open(&mut grants, &path);
        deny_writes(&mut grants, &current);
        grants.activate(Some(&current), Some(true)).unwrap();
        let rejected = open(&mut grants, &invalid);
        deny_writes(&mut grants, &rejected);
        deny_writes(&mut grants, "wrong");
        assert!(grants.activate(Some("wrong"), Some(true)).is_err());
        assert!(grants.open(None).unwrap().is_empty());
        assert!(grants.activate(Some(&rejected), Some(true)).is_err());
        assert!(grants
            .open(Some(FilePath::Path(dir.0.join("missing.pixproj"))))
            .is_err());
        assert_eq!(fs::read(&path).unwrap(), b"original");
        assert_eq!(fs::read(&invalid).unwrap(), b"malformed");
        grants.autosave(Some(&current), ZIP).unwrap();
        assert_eq!(fs::read(&path).unwrap(), ZIP);
    }

    #[test]
    fn only_explicitly_writable_opens_or_successful_manual_saves_allow_autosave() {
        let dir = TestDirectory::create();
        let path = dir.0.join("legacy.pixproj");
        let mut grants = Grants::default();
        for writable in [None, Some(false)] {
            fs::write(&path, b"legacy").unwrap();
            let token = open(&mut grants, &path);
            grants.activate(Some(&token), writable).unwrap();
            assert!(grants.activate(Some(&token), Some(true)).is_err());
            assert!(grants.autosave(Some(&token), ZIP).is_err());
            assert_eq!(fs::read(&path).unwrap(), b"legacy");
            let saved = grants.save(Current(&token), ZIP).unwrap().unwrap();
            assert_eq!(saved["token"], token);
            assert_eq!(fs::read(&path).unwrap(), ZIP);
            grants.autosave(Some(&token), ZIP).unwrap();
        }
    }

    #[cfg(windows)]
    #[test]
    fn failed_replacement_keeps_the_original_and_preserves_autosave_permissions() {
        use std::os::windows::fs::OpenOptionsExt;

        let dir = TestDirectory::create();
        let path = dir.0.join("locked.pixproj");
        let mut grants = Grants::default();
        for writable in [false, true] {
            fs::write(&path, b"original").unwrap();
            let token = open(&mut grants, &path);
            grants.activate(Some(&token), Some(writable)).unwrap();
            // Withhold FILE_SHARE_DELETE to block only replacement.
            let lock = fs::OpenOptions::new()
                .read(true)
                .share_mode(0x01 | 0x02)
                .open(&path)
                .unwrap();
            let error = grants.save(Current(&token), ZIP).unwrap_err();
            assert!(error.starts_with("保存项目失败："));
            assert!(grants.autosave(Some(&token), ZIP).is_err());
            drop(lock);
            assert_eq!(fs::read(&path).unwrap(), b"original");
            assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
            assert_eq!(grants.autosave(Some(&token), ZIP).is_ok(), writable);
            assert_eq!(
                fs::read(&path).unwrap(),
                if writable { ZIP } else { b"original" }
            );
        }
    }

    #[test]
    fn switching_and_revoking_invalidate_stale_active_and_candidate_tokens() {
        let dir = TestDirectory::create();
        let path = dir.0.join("same.pixproj");
        fs::write(&path, b"untouched").unwrap();
        let mut grants = Grants::default();
        let old = open(&mut grants, &path);
        grants.activate(Some(&old), Some(true)).unwrap();
        let current = open(&mut grants, &path);
        grants.activate(Some(&current), Some(true)).unwrap();
        deny_writes(&mut grants, &old);
        let pending = open(&mut grants, &path);
        grants.activate(None, Some(true)).unwrap();
        for token in [&old, &current, &pending] {
            assert!(grants.activate(Some(token), Some(true)).is_err());
            deny_writes(&mut grants, token);
        }
        assert_eq!(fs::read(&path).unwrap(), b"untouched");
    }

    #[test]
    fn save_as_switches_only_after_success_and_autosave_requires_a_token() {
        let dir = TestDirectory::create();
        let original = dir.0.join("a.pixproj");
        let next = dir.0.join("b.pixproj");
        let blocked = dir.0.join("directory.pixproj");
        fs::create_dir(&blocked).unwrap();
        let mut grants = Grants::default();
        let save_as = |path: &Path| SaveAs(Some(FilePath::Path(path.to_owned())));
        let saved = grants.save(save_as(&original), ZIP).unwrap().unwrap();
        let token = saved["token"].as_str().unwrap();
        assert!(grants.save(SaveAs(None), ZIP).unwrap().is_none());
        assert!(grants.save(save_as(&blocked), ZIP).is_err());
        assert!(grants.save(save_as(&dir.0.join("bad.exe")), ZIP).is_err());
        assert!(grants.autosave(None, ZIP).is_err());
        grants.autosave(Some(token), ZIP).unwrap();
        let candidate = open(&mut grants, &original);
        let saved = grants.save(save_as(&next), ZIP).unwrap().unwrap();
        let new_token = saved["token"].as_str().unwrap();
        assert!(grants.activate(Some(&candidate), Some(true)).is_err());
        deny_writes(&mut grants, token);
        grants.autosave(Some(new_token), ZIP).unwrap();
        assert_eq!(fs::read(&next).unwrap(), ZIP);
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 3);
    }

    #[test]
    fn project_writes_reject_nonbinary_truncated_and_oversized_archives() {
        assert!(project_bytes(&InvokeBody::default()).is_err());
        for invalid in [&b"not a zip"[..], &ZIP[..4], &ZIP[..ZIP.len() - 1]] {
            assert!(project_bytes(&InvokeBody::Raw(invalid.to_vec())).is_err());
        }
        assert_eq!(project_bytes(&InvokeBody::Raw(ZIP.to_vec())).unwrap(), ZIP);
        assert!(check_size(256 * 1024 * 1024 + 1).is_ok());
        assert!(check_size(MAX_PROJECT_BYTES).is_ok());
        assert!(check_size(MAX_PROJECT_BYTES + 1)
            .unwrap_err()
            .contains("ZIP32"));
    }

    #[test]
    fn opening_empty_or_changed_projects_fails() {
        let dir = TestDirectory::create();
        let path = dir.0.join("large.pixproj");
        File::create(&path).unwrap();
        assert!(read_project(&path).unwrap_err().contains("为空"));
        fs::write(&path, ZIP).unwrap();
        let (file, len) = read_project(&path).unwrap();
        fs::write(&path, [ZIP, b"extra"].concat()).unwrap();
        assert!(Grants::default()
            .stage(path, file, len)
            .unwrap_err()
            .contains("已变化"));
    }
}
