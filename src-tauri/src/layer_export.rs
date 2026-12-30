//! A native folder choice authorizes one bounded batch. IPC never accepts a path.
use std::{
    collections::HashMap,
    fs::{self, File},
    hash::{BuildHasher, RandomState},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

const LIMIT: usize = 10_000;
const FOLDER: &str = "Pixel Studio 图层";
const EXPIRED: &str = "图层导出凭据已失效，请重新选择文件夹";

#[derive(Default)]
pub struct LayerExport(Mutex<Option<Session>>);

struct Session {
    token: String,
    // Reserved before showing the picker. A reload can revoke a pending choice.
    folder: Option<Folder>,
    remaining: usize,
    numbers: HashMap<String, usize>,
}

impl LayerExport {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Option<Session>>, String> {
        self.0.lock().map_err(|_| "图层导出状态不可用".into())
    }

    fn begin(
        &self,
        count: usize,
        choose: impl FnOnce() -> Result<Option<PathBuf>, String>,
    ) -> Result<Option<(String, PathBuf)>, String> {
        if !(1..=LIMIT).contains(&count) {
            return Err("每次只能导出 1 至 10,000 个图层".into());
        }
        let seed = RandomState::new();
        let token = format!("{:016x}{:016x}", seed.hash_one(0u8), seed.hash_one(1u8));
        {
            let mut active = self.lock()?;
            if active.is_some() {
                return Err("已有图层正在导出".into());
            }
            *active = Some(Session {
                token: token.clone(),
                folder: None,
                remaining: count,
                numbers: HashMap::new(),
            });
        }
        // Do not block the window's navigation / destruction handlers on the dialog.
        let choice = choose();
        let mut active = self.lock()?;
        let mut session = active.take_if(|s| s.token == token).ok_or(EXPIRED)?;
        let Some(parent) = choice? else {
            return Ok(None);
        };
        let folder = Folder::create(&parent).map_err(|e| format!("无法新建图层文件夹：{e}"))?;
        let path = folder.path.clone();
        session.folder = Some(folder);
        *active = Some(session);
        Ok(Some((token, path)))
    }

    fn write(&self, token: &str, encoded: &str, bytes: &[u8]) -> Result<String, String> {
        let mut active = self.lock()?;
        let session = active
            .as_mut()
            .filter(|s| s.token == token)
            .ok_or(EXPIRED)?;
        let folder = session.folder.as_ref().ok_or(EXPIRED)?;
        let result = (|| {
            // Same framing check as single-image export. Do not allocate a second bitmap.
            if !bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
                || !bytes.ends_with(b"\0\0\0\0IEND\xae\x42\x60\x82")
            {
                return Err("图层导出数据不是 PNG".into());
            }
            let stem = layer_stem(encoded)?;
            let next = session.numbers.entry(stem.to_lowercase()).or_insert(1);
            folder.write(&stem, next, bytes)
        })();
        // Each authorized attempt consumes one slot, including a failed item. The
        // caller can continue with subsequent layers and report individual failures.
        session.remaining -= 1;
        if session.remaining == 0 {
            *active = None;
        }
        result
    }

    fn end(&self, token: &str) -> Result<(), String> {
        let mut active = self.lock()?;
        if active.as_ref().is_some_and(|s| s.token != token) {
            return Err(EXPIRED.into());
        }
        *active = None;
        Ok(())
    }

    /// Revoke the grant when the main page reloads or its window is destroyed.
    pub fn reset(&self) {
        if let Ok(mut active) = self.lock() {
            *active = None;
        }
    }
}

fn layer_stem(encoded: &str) -> Result<String, String> {
    const INVALID: &str = "图层名称编码无效";
    let mut bytes = Vec::with_capacity(encoded.len());
    let mut input = encoded.bytes();
    while let Some(byte) = input.next() {
        bytes.push(if byte == b'%' {
            let mut hex = || {
                input
                    .next()
                    .and_then(|b| char::from(b).to_digit(16))
                    .ok_or(INVALID)
            };
            (hex()? * 16 + hex()?) as u8
        } else {
            byte
        });
    }
    let name = String::from_utf8(bytes).map_err(|_| INVALID)?;
    let invalid = |c: char| {
        c.is_control()
            || "<>:\"/\\|?*".contains(c)
            || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
    };
    let trim = |c: char| c == '.' || c.is_whitespace();
    let clean = name.replace(invalid, "_");
    let clean = clean.trim_matches(trim);
    // Imported images commonly retain their original filename as the layer name.
    let stem = match clean.rsplit_once('.') {
        Some((base, ext))
            if matches!(
                ext.to_ascii_lowercase().as_str(),
                "png" | "jpg" | "jpeg" | "webp" | "bmp"
            ) =>
        {
            base
        }
        _ => clean,
    };
    // Leave space for the counter and extension on both UTF-8 and UTF-16 filesystems.
    let stem = stem[..stem.floor_char_boundary(220)].trim_end_matches(trim);
    if stem.is_empty() {
        return Ok("图层".into());
    }
    let base = stem
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    if matches!(
        base.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$"
    ) || base
        .strip_prefix("COM")
        .or_else(|| base.strip_prefix("LPT"))
        .is_some_and(|n| n.chars().count() == 1 && "0123456789¹²³".contains(n))
    {
        Ok(format!("_{stem}"))
    } else {
        Ok(stem.to_owned())
    }
}

fn numbered(stem: &str, n: usize) -> String {
    if n == 1 {
        stem.to_owned()
    } else {
        format!("{stem} ({n})")
    }
}

struct Folder {
    path: PathBuf,
    // Windows: keep every component pinned, including the newly created directory.
    #[cfg(windows)]
    _guards: Vec<File>,
    #[cfg(unix)]
    directory: File,
}

#[cfg(windows)]
fn guard_directory(path: &Path) -> io::Result<File> {
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use windows_sys::Win32::Storage::FileSystem::{
        FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
        FILE_SHARE_READ,
    };
    let handle = File::options()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)?;
    let info = handle.metadata()?;
    if !info.is_dir() || info.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(io::Error::other("请选择不含链接的本地文件夹"));
    }
    Ok(handle)
}

impl Folder {
    fn create(parent: &Path) -> io::Result<Self> {
        if !parent.is_absolute() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        #[cfg(windows)]
        let mut guards = {
            use std::path::{Component, Prefix};
            if !matches!(parent.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
            {
                return Err(io::Error::other("请选择本地磁盘上的文件夹"));
            }
            parent
                .ancestors()
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .map(guard_directory)
                .collect::<io::Result<Vec<_>>>()?
        };
        #[cfg(unix)]
        if parent.canonicalize()? != parent {
            return Err(io::Error::other("请选择不含链接的本地文件夹"));
        }
        for n in 1..=LIMIT {
            let path = parent.join(numbered(FOLDER, n));
            match fs::create_dir(&path) {
                Ok(()) => (),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(e),
            }
            #[cfg(windows)]
            guards.push(guard_directory(&path)?);
            return Ok(Self {
                #[cfg(windows)]
                _guards: guards,
                #[cfg(unix)]
                directory: File::open(&path)?,
                path,
            });
        }
        Err(io::Error::other("同名文件夹过多，请更换保存位置"))
    }

    fn write(&self, stem: &str, next: &mut usize, bytes: &[u8]) -> Result<String, String> {
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let id = |m: fs::Metadata| (m.dev(), m.ino());
            if self.path.canonicalize().as_ref().ok() != Some(&self.path)
                || self.path.symlink_metadata().map(id).ok()
                    != self.directory.metadata().map(id).ok()
            {
                return Err("图层导出文件夹已更改，请重新选择".into());
            }
        }
        #[cfg(not(target_os = "linux"))]
        let parent = &self.path;
        #[cfg(target_os = "linux")]
        let parent = {
            use std::os::fd::AsRawFd;
            PathBuf::from(format!("/proc/self/fd/{}", self.directory.as_raw_fd()))
        };
        // An existence check followed by atomic_write would still replace a raced-in file.
        // create_new reserves the name without following an existing final-component link.
        let mut options = File::options();
        options.write(true).create_new(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            use windows_sys::Win32::Storage::FileSystem::{
                DELETE, FILE_FLAG_OPEN_REPARSE_POINT, FILE_GENERIC_WRITE,
            };
            options
                .share_mode(0)
                .access_mode(FILE_GENERIC_WRITE | DELETE)
                .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
        }
        for _ in 0..=LIMIT {
            let name = format!("{}.png", numbered(stem, *next));
            *next += 1;
            let path = parent.join(&name);
            let mut file = match options.open(&path) {
                Ok(file) => file,
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(format!("无法创建 {name}：{e}")),
            };
            if let Err(e) = file.write_all(bytes).and_then(|_| file.sync_all()) {
                discard(&file, &path);
                return Err(format!("无法写入 {name}：{e}"));
            }
            return Ok(name);
        }
        Err(format!("无法为 {stem} 分配未占用的文件名"))
    }
}

#[cfg(windows)]
fn discard(file: &File, _path: &Path) {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        FileDispositionInfo, SetFileInformationByHandle, FILE_DISPOSITION_INFO,
    };
    let disposition = FILE_DISPOSITION_INFO { DeleteFile: true };
    // SAFETY: delete only our still-open, exclusive handle. Never remove a path after closing it.
    unsafe {
        SetFileInformationByHandle(
            file.as_raw_handle(),
            FileDispositionInfo,
            (&raw const disposition).cast(),
            size_of_val(&disposition) as u32,
        );
    }
}

#[cfg(unix)]
fn discard(file: &File, path: &Path) {
    use std::os::unix::fs::MetadataExt;
    if let (Ok(a), Ok(b)) = (file.metadata(), path.symlink_metadata()) {
        if (a.dev(), a.ino()) == (b.dev(), b.ino()) {
            let _ = fs::remove_file(path);
        }
    }
}

fn check_window(window: &tauri::Window) -> Result<(), String> {
    if window.label() != "main" {
        return Err("仅主窗口可导出图层".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn begin_layer_export(
    window: tauri::Window,
    state: tauri::State<'_, LayerExport>,
    count: usize,
) -> Result<Option<(String, PathBuf)>, String> {
    use tauri_plugin_dialog::DialogExt;
    check_window(&window)?;
    state.begin(count, || {
        window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("选择保存位置，将自动新建图层文件夹")
            .blocking_pick_folder()
            .map(|folder| folder.into_path().map_err(|e| e.to_string()))
            .transpose()
    })
}

#[tauri::command]
pub async fn write_layer_png(
    window: tauri::Window,
    state: tauri::State<'_, LayerExport>,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    check_window(&window)?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("无效的图层导出数据".into());
    };
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
    };
    state.write(
        header("x-export-token").ok_or(EXPIRED)?,
        header("x-layer-name").ok_or("缺少图层名称")?,
        bytes,
    )
}

#[tauri::command]
pub async fn end_layer_export(
    window: tauri::Window,
    state: tauri::State<'_, LayerExport>,
    token: String,
) -> Result<(), String> {
    check_window(&window)?;
    state.end(&token)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atomic_write::test_support::TestDirectory;

    const PNG: &[u8] = include_bytes!("../icons/icon.png");

    fn begin(state: &LayerExport, dir: &TestDirectory, count: usize) -> String {
        let (token, folder) = state
            .begin(count, || Ok(Some(dir.0.clone())))
            .unwrap()
            .unwrap();
        assert_eq!(folder.parent(), Some(dir.0.as_path()));
        assert!(folder.is_dir());
        token
    }

    #[test]
    fn names_decode_once_and_cannot_supply_paths_or_devices() {
        for (name, expected) in [
            ("", "图层"),
            ("%20..%20", "图层"),
            ("%E9%9B%AA%20%F0%9F%8C%99%2B%2520.JpG", "雪 🌙+%20"),
            ("..%2f..%5cA%3AB%00%3f%2a.png", "_.._A_B___"),
            ("Nul%20.txt", "_Nul .txt"),
            ("CoN.PnG", "_CoN"),
            ("COM1", "_COM1"),
            ("lpt%c2%b3.webp", "_lpt³"),
            ("COM10", "COM10"),
        ] {
            assert_eq!(layer_stem(name).unwrap(), expected);
        }
        for name in ["%", "%3", "%1G", "%ff", "%ED%A0%80"] {
            assert!(layer_stem(name).is_err());
        }
        let name = layer_stem(&"%E9%9B%AA".repeat(100)).unwrap();
        assert_eq!(name, "雪".repeat(73));
    }

    #[test]
    fn invalid_count_cancellation_and_reload_do_not_leave_a_grant() {
        let dir = TestDirectory::create();
        let state = LayerExport::default();
        for count in [0, LIMIT + 1] {
            assert!(state.begin(count, || panic!("unexpected picker")).is_err());
        }
        assert_eq!(state.begin(LIMIT, || Ok(None)), Ok(None));
        assert!(state.begin(1, || Err("取消".into())).is_err());
        let late = state.begin(1, || {
            assert!(state.begin(1, || panic!("second picker")).is_err());
            state.reset();
            Ok(Some(dir.0.clone()))
        });
        assert_eq!(late, Err(EXPIRED.into()));
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 0);
        let token = begin(&state, &dir, LIMIT);
        state.reset();
        assert!(state.write(&token, "a", PNG).is_err());
    }

    #[test]
    fn failed_items_are_bounded_and_stale_tokens_cannot_end_a_new_batch() {
        let dir = TestDirectory::create();
        let state = LayerExport::default();
        let first = begin(&state, &dir, 3);
        assert!(state.write("wrong", "x", PNG).is_err());
        assert!(state.write(&first, "x", &PNG[..PNG.len() - 1]).is_err());
        assert!(state.write(&first, "%ff", PNG).is_err());
        assert_eq!(state.write(&first, "", PNG).unwrap(), "图层.png");
        assert!(state.write(&first, "x", PNG).is_err());
        state.end(&first).unwrap();
        assert_eq!(fs::read_dir(dir.0.join(FOLDER)).unwrap().count(), 1);
        let second = begin(&state, &dir, 2);
        assert_ne!(first, second);
        assert!(state.end(&first).is_err());
        assert!(state.write(&first, "x", PNG).is_err());
        assert_eq!(state.write(&second, "x", PNG).unwrap(), "x.png");
        state.end(&second).unwrap();
        assert!(state.write(&second, "x", PNG).is_err());
    }

    #[test]
    fn new_folder_and_exclusive_numbering_preserve_existing_files() {
        let dir = TestDirectory::create();
        let state = LayerExport::default();
        let existing = dir.0.join(FOLDER);
        fs::create_dir(&existing).unwrap();
        let original = existing.join("original.png");
        fs::write(&original, b"keep").unwrap();
        let token = begin(&state, &dir, 3);
        let folder = dir.0.join(format!("{FOLDER} (2)"));
        fs::write(folder.join("a.png"), b"keep").unwrap();
        fs::write(folder.join("a (2).png"), b"keep").unwrap();
        for (encoded, expected) in [
            ("a.png", "a (3).png"),
            ("A", "A (4).png"),
            ("%2E%2E%2F%E9%9B%AA", "_雪.png"),
        ] {
            assert_eq!(state.write(&token, encoded, PNG).unwrap(), expected);
            assert_eq!(fs::read(folder.join(expected)).unwrap(), PNG);
        }
        assert_eq!(fs::read(original).unwrap(), b"keep");
        assert_eq!(fs::read(folder.join("a.png")).unwrap(), b"keep");
        assert_eq!(fs::read(folder.join("a (2).png")).unwrap(), b"keep");
    }

    #[test]
    fn exclusive_write_never_replaces_an_existing_hard_link() {
        let dir = TestDirectory::create();
        let original = dir.0.join("original.png");
        fs::write(&original, b"keep").unwrap();
        // Install the fixture before pinning the directory. Windows denies
        // creation of new hard links while the export guard is held.
        let link = dir.0.join("a.png");
        fs::hard_link(&original, &link).unwrap();
        let folder = Folder {
            path: dir.0.clone(),
            #[cfg(windows)]
            _guards: vec![guard_directory(&dir.0).unwrap()],
            #[cfg(unix)]
            directory: File::open(&dir.0).unwrap(),
        };
        let mut next = 1;
        assert_eq!(folder.write("a", &mut next, PNG).unwrap(), "a (2).png");
        assert_eq!(fs::read(original).unwrap(), b"keep");
        assert_eq!(fs::read(link).unwrap(), b"keep");
        assert_eq!(fs::read(dir.0.join("a (2).png")).unwrap(), PNG);
    }

    #[test]
    fn cannot_redirect_an_active_export_to_another_folder() {
        let dir = TestDirectory::create();
        let state = LayerExport::default();
        let token = begin(&state, &dir, 2);
        let folder = dir.0.join(FOLDER);
        let moved = dir.0.join("moved");
        #[cfg(windows)]
        {
            assert!(fs::rename(&folder, &moved).is_err());
            state.end(&token).unwrap();
            fs::rename(&folder, &moved).unwrap();
        }
        #[cfg(unix)]
        {
            fs::rename(&folder, &moved).unwrap();
            std::os::unix::fs::symlink(&dir.0, &folder).unwrap();
            assert!(state.write(&token, "x", PNG).is_err());
            assert!(!dir.0.join("x.png").exists());
        }
    }
}
