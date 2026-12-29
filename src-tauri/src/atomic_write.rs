use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

struct StagedWrite {
    path: PathBuf,
    pending: bool,
}

impl Drop for StagedWrite {
    fn drop(&mut self) {
        if self.pending {
            let _ = fs::remove_file(&self.path);
        }
    }
}

fn stage_write(parent: &Path, kind: &str) -> io::Result<(StagedWrite, File)> {
    // A unique, exclusively created file keeps interrupted writes away from the destination.
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // Keep the staged file private while checking a potentially large destination.
        options.share_mode(0);
    }
    for _ in 0..32 {
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let path = parent.join(format!(".pixel-studio-{}-{id}.tmp", std::process::id()));
        match options.open(&path) {
            Ok(file) => {
                return Ok((
                    StagedWrite {
                        path,
                        pending: true,
                    },
                    file,
                ))
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::new(
        io::ErrorKind::AlreadyExists,
        format!("无法创建{kind}临时文件"),
    ))
}

pub(crate) fn atomic_write(destination: &Path, bytes: &[u8], kind: &str) -> io::Result<()> {
    write_staged(
        destination,
        kind,
        |file| file.write_all(bytes),
        |_| Ok(Some(())),
    )
    .map(|_| ())
}

/// Inspect the synced file and check the destination immediately before replacement.
/// `None` vetoes the rename; a successful rename returns the staged file's metadata.
pub(crate) fn write_staged<T>(
    destination: &Path,
    kind: &str,
    write: impl FnOnce(&mut File) -> io::Result<()>,
    before_replace: impl FnOnce(&File) -> io::Result<Option<T>>,
) -> io::Result<Option<T>> {
    let Some(parent) = destination.parent().filter(|p| !p.as_os_str().is_empty()) else {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("无效的{kind}保存目录"),
        ));
    };
    let (mut staged, mut file) = stage_write(parent, kind)?;
    let result = write(&mut file)
        .and_then(|_| file.sync_all())
        .and_then(|_| before_replace(&file));
    // Close the handle before replacement on Windows, including on write error.
    drop(file);
    let Some(metadata) = result? else {
        return Ok(None);
    };
    fs::rename(&staged.path, destination)?;
    staged.pending = false;
    Ok(Some(metadata))
}

#[cfg(test)]
pub(crate) mod test_support {
    use super::*;

    pub(crate) struct TestDirectory(pub PathBuf);

    impl TestDirectory {
        pub(crate) fn create() -> Self {
            let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "pixel-studio-write-test-{}-{id}",
                std::process::id()
            ));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{test_support::TestDirectory, *};

    #[test]
    fn a_change_during_staging_can_veto_the_rename_and_cleans_the_staged_file() {
        let dir = TestDirectory::create();
        let destination = dir.0.join("current.pixproj");
        fs::write(&destination, b"original").unwrap();
        let result = write_staged(
            &destination,
            "项目",
            |file| {
                file.write_all(b"pending")?;
                fs::write(&destination, b"external")
            },
            |file| {
                assert_eq!(file.metadata()?.len(), 7);
                Ok((fs::read(&destination)? == b"original").then_some(()))
            },
        );
        assert_eq!(result.unwrap(), None);
        assert_eq!(fs::read(&destination).unwrap(), b"external");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }

    #[test]
    fn partial_write_error_keeps_the_original_png_and_removes_the_staged_file() {
        let dir = TestDirectory::create();
        let destination = dir.0.join("原始图片.png");
        let original: &[u8] = include_bytes!("../icons/icon.png");
        fs::write(&destination, original).unwrap();

        let result = write_staged(
            &destination,
            "PNG",
            |file| {
                file.write_all(b"\x89PNG\r\n\x1a\n")?;
                Err(io::Error::from(io::ErrorKind::WriteZero))
            },
            |_| -> io::Result<Option<()>> { panic!("cannot commit a partial write") },
        );
        assert_eq!(result.unwrap_err().kind(), io::ErrorKind::WriteZero);
        assert_eq!(fs::read(&destination).unwrap(), original);
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }
}
