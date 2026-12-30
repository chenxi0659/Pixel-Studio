//! The profile stores paths only. Listing entries must never touch the listed files.
use super::{check_path, new_id};
use crate::atomic_write::atomic_write;
use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Component, Path, PathBuf},
};

const LIMIT: usize = 10;
const MAX_INDEX_BYTES: u64 = 1024 * 1024;
const INDEX: &str = "pixel-studio-recent.json";

struct Entry {
    id: String,
    path: PathBuf,
}

#[derive(Default)]
pub(super) struct RecentProjects {
    index: Option<PathBuf>,
    entries: Vec<Entry>,
}

impl RecentProjects {
    pub(super) fn load(profile: PathBuf) -> Self {
        let mut recent = Self::default();
        #[cfg(not(windows))]
        let _ = fs::create_dir_all(&profile);
        // Resolve aliases of the profile only. Never canonicalize a project
        // path while loading the list, or silently follow a moved parent.
        let Ok(profile) = profile.canonicalize() else {
            return recent;
        };
        let index = profile.join(INDEX);
        match read_index(&index) {
            Ok(paths) => {
                // No writes until index is attached. Newest wins over duplicates.
                for path in paths.iter().take(LIMIT).rev() {
                    recent.remember(path);
                }
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            // An unreadable index can contain valid history. Keep this session
            // in memory so a later save cannot replace it with a partial list.
            Err(_) => return recent,
        }
        recent.index = Some(index);
        recent
    }

    pub(super) fn list(&self) -> Vec<serde_json::Value> {
        self.entries
            .iter()
            .map(|entry| {
                serde_json::json!({
                    "id": entry.id,
                    "name": entry.path.file_name().unwrap_or_default().to_string_lossy(),
                })
            })
            .collect()
    }

    pub(super) fn resolve(&self, id: &str) -> Result<PathBuf, String> {
        self.entries
            .iter()
            .find(|entry| entry.id == id)
            .map(|entry| entry.path.clone())
            .ok_or_else(|| "最近项目记录已失效，请使用“打开项目”重新选择".into())
    }

    pub(super) fn remember(&mut self, path: &Path) {
        if !allowed(path) {
            return;
        }
        let id = match self.entries.iter().position(|e| same_path(&e.path, path)) {
            Some(i) => self.entries.remove(i).id,
            None => format!("recent-{}", new_id()),
        };
        self.entries.insert(
            0,
            Entry {
                id,
                path: path.into(),
            },
        );
        self.entries.truncate(LIMIT);
        // The project was already activated or saved. Keep the in-memory list
        // usable even if the profile is read-only or the disk is full.
        let Some(index) = &self.index else {
            return;
        };
        let paths: Vec<_> = self.entries.iter().map(|e| &e.path).collect();
        let Ok(bytes) = serde_json::to_vec(&paths) else {
            return;
        };
        if bytes.len() as u64 <= MAX_INDEX_BYTES {
            let _ = atomic_write(index, &bytes, "最近项目");
        }
    }
}

fn read_index(path: &Path) -> io::Result<Vec<PathBuf>> {
    let file = open_file(path)?;
    let mut bytes = Vec::new();
    file.take(MAX_INDEX_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_INDEX_BYTES {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(serde_json::from_slice(&bytes)?)
}

fn same_path(a: &Path, b: &Path) -> bool {
    #[cfg(windows)]
    {
        let key = |p: &Path| {
            p.to_string_lossy()
                .trim_start_matches(r"\\?\")
                .replace('/', "\\")
                .to_lowercase()
        };
        key(a) == key(b)
    }
    #[cfg(not(windows))]
    {
        a == b
    }
}

// Lexical checks only: a missing file should still be visible on the start page.
fn allowed(path: &Path) -> bool {
    path.is_absolute()
        && check_path(path).is_ok()
        && path
            .to_str()
            .is_some_and(|s| s.len() <= 32768 && !s.chars().any(char::is_control))
        && path.components().all(|part| match part {
            Component::RootDir => true,
            #[cfg(windows)]
            Component::Prefix(prefix) => matches!(
                prefix.kind(),
                std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)
            ),
            #[cfg(windows)]
            Component::Normal(name) => windows_name(&name.to_string_lossy()),
            #[cfg(not(windows))]
            Component::Normal(_) => true,
            _ => false,
        })
}

#[cfg(windows)]
fn windows_name(name: &str) -> bool {
    // Reject alternate data streams and DOS devices before any filesystem call.
    let base = name
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    !name.contains([':', '/', '*', '?', '"', '<', '>', '|'])
        && !name.ends_with(['.', ' '])
        && !matches!(
            base.as_str(),
            "CON" | "NUL" | "PRN" | "AUX" | "CONIN$" | "CONOUT$"
        )
        && !base
            .strip_prefix("COM")
            .or_else(|| base.strip_prefix("LPT"))
            .is_some_and(|s| s.chars().count() == 1 && "0123456789¹²³".contains(s))
}

fn linked(info: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        info.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    {
        info.is_symlink()
    }
}

// Recheck every parent from the root before looking up children. On Windows
// this includes junctions, which are not necessarily reported as symlinks.
pub(super) fn open_file(path: &Path) -> io::Result<File> {
    let denied = io::ErrorKind::PermissionDenied;
    for parent in path
        .ancestors()
        .skip(1)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
    {
        let info = parent.symlink_metadata()?;
        if linked(&info) || !info.is_dir() {
            return Err(denied.into());
        }
    }
    let before = path.symlink_metadata()?;
    if linked(&before) || !before.is_file() {
        return Err(denied.into());
    }
    let mut options = File::options();
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::{
            FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ,
        };
        options
            .share_mode(FILE_SHARE_READ)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    }
    let file = options.read(true).open(path)?;
    let info = file.metadata()?;
    if linked(&info) || !info.is_file() {
        return Err(denied.into());
    }
    #[cfg(windows)]
    if super::file_info(&file)?.nNumberOfLinks != 1 || !matches_handle(&file, path) {
        return Err(denied.into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if info.nlink() != 1 || (before.dev(), before.ino()) != (info.dev(), info.ino()) {
            return Err(denied.into());
        }
    }
    Ok(file)
}

#[cfg(windows)]
fn matches_handle(file: &File, path: &Path) -> bool {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::GetFinalPathNameByHandleW;
    // A parent can be redirected between checking it and opening the file.
    // Compare the actual handle's resolved path before reading any contents.
    let mut buf = vec![0u16; 32768];
    // SAFETY: the handle is borrowed from file; the count is in writable UTF-16 units.
    let len = unsafe {
        GetFinalPathNameByHandleW(file.as_raw_handle(), buf.as_mut_ptr(), buf.len() as u32, 0)
    } as usize;
    if len == 0 || len >= buf.len() {
        return false;
    }
    let Ok(actual) = String::from_utf16(&buf[..len]) else {
        return false;
    };
    same_path(Path::new(&actual), path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atomic_write::test_support::TestDirectory;

    #[test]
    fn order_and_eviction_survive_reload_without_accessing_missing_targets() {
        let profile = TestDirectory::create();
        let mut recent = RecentProjects::load(profile.0.clone());
        let project = |n| profile.0.join(format!("folder-{n}")).join("同名.pixproj");
        recent.remember(&project(0));
        let old = recent.list()[0]["id"].as_str().unwrap().to_owned();
        for n in 1..=10 {
            recent.remember(&project(n));
        }
        assert!(recent.resolve(&old).is_err());
        recent.remember(&project(2));
        let expected: Vec<_> = [2, 10, 9, 8, 7, 6, 5, 4, 3, 1].map(project).into();
        for list in [recent, RecentProjects::load(profile.0.clone())] {
            let entries = list.list();
            assert_eq!(entries.len(), 10);
            for (entry, path) in entries.iter().zip(&expected) {
                assert_eq!(entry["name"], "同名.pixproj");
                assert_eq!(list.resolve(entry["id"].as_str().unwrap()).unwrap(), *path);
            }
        }
        assert_eq!(fs::read_dir(&profile.0).unwrap().count(), 1);
    }

    #[test]
    fn malformed_oversized_and_invalid_paths_cannot_supply_recent_entries() {
        let profile = TestDirectory::create();
        let index = profile.0.join(INDEX);
        let load = || RecentProjects::load(profile.0.clone());
        fs::write(&index, b"{incomplete").unwrap();
        assert!(load().list().is_empty());
        let valid = profile.0.join("valid.pixproj");
        let mut oversized = serde_json::to_vec(&[&valid]).unwrap();
        oversized.resize(MAX_INDEX_BYTES as usize + 1, b' ');
        fs::write(&index, oversized).unwrap();
        assert!(load().list().is_empty());
        let paths = [
            PathBuf::from("relative.pixproj"),
            profile.0.join("../other.pixproj"),
            profile.0.join("bad.png"),
            valid.clone(),
            valid.clone(),
        ];
        fs::write(&index, serde_json::to_vec(&paths).unwrap()).unwrap();
        let mut recent = load();
        assert_eq!(recent.list().len(), 1);
        assert_eq!(recent.list()[0]["name"], "valid.pixproj");
        recent.remember(&valid);
        assert_eq!(read_index(&index).unwrap(), [valid]);
    }

    #[cfg(windows)]
    #[test]
    fn rejects_network_device_and_stream_paths_and_deduplicates_local_aliases() {
        let mut recent = RecentProjects::default();
        for path in [
            r"\\server\share\x.pixproj",
            r"\\?\UNC\server\share\x.pixproj",
            r"\\.\pipe\x.pixproj",
            r"C:relative.pixproj",
            r"C:\x.txt:data.pixproj",
            r"C:\folder.\x.pixproj",
            r"C:\NUL.pixproj",
            r"C:\COM1.pixproj",
        ] {
            assert!(!allowed(Path::new(path)), "{path}");
        }
        recent.remember(Path::new(r"C:\Folder\NAME.pixproj"));
        recent.remember(Path::new(r"\\?\c:\folder\name.PIXPROJ"));
        assert_eq!(recent.list().len(), 1);
        assert_eq!(recent.list()[0]["name"], "name.PIXPROJ");
    }

    #[test]
    fn parent_redirect_is_rejected_even_when_the_file_itself_is_regular() {
        let dir = TestDirectory::create();
        let actual = dir.0.join("actual");
        let redirect = dir.0.join("redirect");
        fs::create_dir(&actual).unwrap();
        fs::write(actual.join("test.pixproj"), b"original").unwrap();
        #[cfg(windows)]
        {
            // A local NTFS junction does not need the symlink privilege.
            let output = std::process::Command::new("cmd.exe")
                .current_dir(&dir.0)
                .args(["/d", "/c", "mklink", "/J", "redirect", "actual"])
                .output()
                .unwrap();
            assert!(output.status.success(), "{output:?}");
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(&actual, &redirect).unwrap();
        let path = redirect.join("test.pixproj");
        assert!(path.is_file());
        assert_eq!(
            open_file(&path).unwrap_err().kind(),
            io::ErrorKind::PermissionDenied
        );
    }

    #[cfg(windows)]
    #[test]
    fn unavailable_index_at_startup_does_not_erase_saved_history_later() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = TestDirectory::create();
        let index = dir.0.join(INDEX);
        let first = dir.0.join("first.pixproj");
        RecentProjects::load(dir.0.clone()).remember(&first);
        let lock = File::options()
            .read(true)
            .share_mode(0)
            .open(&index)
            .unwrap();
        let mut recent = RecentProjects::load(dir.0.clone());
        drop(lock);
        assert!(recent.list().is_empty());
        recent.remember(&dir.0.join("second.pixproj"));
        assert_eq!(recent.list()[0]["name"], "second.pixproj");
        assert_eq!(read_index(&index).unwrap(), [first]);
    }

    #[cfg(windows)]
    #[test]
    fn failed_index_replacement_keeps_last_known_paths_and_cleans_temporary_file() {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;
        let dir = TestDirectory::create();
        let index = dir.0.join(INDEX);
        let mut recent = RecentProjects::load(dir.0.clone());
        let first = dir.0.join("first.pixproj");
        recent.remember(&first);
        let lock = File::options()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(&index)
            .unwrap();
        recent.remember(&dir.0.join("second.pixproj"));
        drop(lock);
        assert_eq!(recent.list().len(), 2);
        assert_eq!(read_index(&index).unwrap(), [first]);
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }
}
