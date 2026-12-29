use std::{
    fs::File,
    io::Read,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::{atomic_write::atomic_write, has_extension};

const MAX_PROJECT_BYTES: u64 = 256 * 1024 * 1024;
const PROJECT_TOKEN: &str = "x-pixel-project-token";
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Clone)]
struct Grant {
    token: String,
    path: PathBuf,
    allow_autosave: bool,
}

enum SaveTarget<'a> {
    Current(&'a str),
    SaveAs(Option<FilePath>),
}

#[derive(Default)]
struct Grants {
    active: Option<Grant>,
    candidate: Option<Grant>,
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
        let grant = new_grant(path);
        let header = serde_json::to_vec(&metadata(&grant)).map_err(|e| e.to_string())?;
        let offset = 4 + header.len();
        let mut response = Vec::with_capacity(offset + len as usize);
        response.extend_from_slice(&(header.len() as u32).to_le_bytes());
        response.extend_from_slice(&header);
        file.take(MAX_PROJECT_BYTES + 1)
            .read_to_end(&mut response)
            .map_err(|e| format!("读取项目失败：{e}"))?;
        check_size((response.len() - offset) as u64)?;
        self.candidate = Some(grant);
        Ok(response)
    }

    fn activate(&mut self, token: Option<&str>, writable: Option<bool>) -> Result<(), String> {
        let Some(token) = token else {
            *self = Self::default();
            return Ok(());
        };
        // Only the latest open, after frontend validation, can become current.
        let mut grant = self
            .candidate
            .take_if(|grant| grant.token == token)
            .ok_or("项目打开凭据已失效，请重新打开")?;
        grant.allow_autosave = writable == Some(true);
        self.active = Some(grant);
        Ok(())
    }

    fn current(&self, token: &str) -> Result<&Grant, String> {
        self.active
            .as_ref()
            .filter(|grant| grant.token == token)
            .ok_or_else(|| "项目保存凭据已失效，请使用另存为".into())
    }

    fn autosave(&self, token: Option<&str>, bytes: &[u8]) -> Result<(), String> {
        let grant = self.current(token.ok_or("缺少项目保存凭据")?)?;
        if !grant.allow_autosave {
            return Err("请先手动保存此项目".into());
        }
        write_project(&grant.path, bytes)
    }

    fn save(
        &mut self,
        target: SaveTarget<'_>,
        bytes: &[u8],
    ) -> Result<Option<serde_json::Value>, String> {
        let mut grant = match target {
            SaveTarget::Current(token) => self.current(token)?.clone(),
            SaveTarget::SaveAs(Some(file)) => {
                new_grant(file.into_path().map_err(|e| e.to_string())?)
            }
            SaveTarget::SaveAs(None) => return Ok(None),
        };
        write_project(&grant.path, bytes)?;
        grant.allow_autosave = true;
        let result = metadata(&grant);
        self.active = Some(grant);
        self.candidate = None;
        Ok(Some(result))
    }
}

#[derive(Default)]
pub struct ProjectAccess(Mutex<Grants>);

impl ProjectAccess {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Grants>, String> {
        self.0.lock().map_err(|_| "项目操作状态不可用".into())
    }
}

fn new_grant(path: PathBuf) -> Grant {
    Grant {
        token: NEXT_ID.fetch_add(1, Ordering::Relaxed).to_string(),
        path,
        allow_autosave: false,
    }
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

fn metadata(grant: &Grant) -> serde_json::Value {
    serde_json::json!({
        "name": grant.path.file_name().unwrap_or_default().to_string_lossy(),
        "token": grant.token,
    })
}

fn read_project(path: &Path) -> Result<(File, u64), String> {
    if !path.is_file() {
        return Err("请选择普通项目文件".into());
    }
    let file = File::open(path).map_err(|e| format!("无法打开项目：{e}"))?;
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
        return Err("项目文件不能超过 256 MiB".into());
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

fn write_project(path: &Path, bytes: &[u8]) -> Result<(), String> {
    check_path(path)?;
    atomic_write(path, bytes, "项目").map_err(|e| format!("保存项目失败：{e}"))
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
    use crate::atomic_write::test_support::TestDirectory;
    use std::fs;

    // ZIP STORE containing project.json = {}. Manifest validation belongs to the frontend.
    const ZIP: &[u8] = b"PK\x03\x04\x14\0\0\0\0\0\0\0!\0C\xbf\xa6\xa3\x02\0\0\0\x02\0\0\0\x0c\0\0\0project.json{}\
        PK\x01\x02\x14\0\x14\0\0\0\0\0\0\0!\0C\xbf\xa6\xa3\x02\0\0\0\x02\0\0\0\x0c\0\0\0\0\0\0\0\0\0\0\0\x80\x01\0\0\0\0project.json\
        PK\x05\x06\0\0\0\0\x01\0\x01\0:\0\0\0,\0\0\0\0\0";

    fn open(grants: &mut Grants, path: &Path) -> String {
        let response = grants.open(Some(FilePath::Path(path.to_owned()))).unwrap();
        let len = u32::from_le_bytes(response[..4].try_into().unwrap()) as usize;
        let header: serde_json::Value = serde_json::from_slice(&response[4..4 + len]).unwrap();
        assert_eq!(&response[4 + len..], fs::read(path).unwrap());
        header["token"].as_str().unwrap().into()
    }

    fn deny_writes(grants: &mut Grants, token: &str) {
        assert!(grants.autosave(Some(token), ZIP).is_err());
        assert!(grants.save(Current(token), ZIP).is_err());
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
            assert!(grants.save(Current(&token), ZIP).is_err());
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
        assert!(check_size(MAX_PROJECT_BYTES).is_ok());
        assert!(check_size(MAX_PROJECT_BYTES + 1).is_err());
    }

    #[test]
    fn opening_oversized_and_empty_projects_fails_before_reading() {
        let dir = TestDirectory::create();
        let path = dir.0.join("large.pixproj");
        let file = File::create(&path).unwrap();
        assert!(read_project(&path).unwrap_err().contains("为空"));
        file.set_len(MAX_PROJECT_BYTES + 1).unwrap();
        assert!(read_project(&path).unwrap_err().contains("256 MiB"));
    }
}
