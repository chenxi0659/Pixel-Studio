use crate::{atomic_write::atomic_write, has_extension};
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::{DialogExt, FilePath};

enum Format {
    Png,
    Jpeg,
    WebP,
}

impl Format {
    // Check the encoder's signature and framing without decoding another full-size bitmap.
    fn matches(&self, bytes: &[u8]) -> bool {
        match self {
            Self::Png => {
                bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
                    && bytes.ends_with(b"\0\0\0\0IEND\xae\x42\x60\x82")
            }
            Self::Jpeg => {
                bytes.len() > 5
                    && bytes.starts_with(b"\xff\xd8\xff")
                    && bytes.ends_with(b"\xff\xd9")
            }
            Self::WebP => {
                let Some((header, payload)) = bytes.split_first_chunk::<20>() else {
                    return false;
                };
                let riff_size = u32::from_le_bytes([header[4], header[5], header[6], header[7]]);
                let chunk_size =
                    u32::from_le_bytes([header[16], header[17], header[18], header[19]]);
                header.starts_with(b"RIFF")
                    && riff_size as usize == bytes.len() - 8
                    && riff_size % 2 == 0
                    && &header[8..12] == b"WEBP"
                    && matches!(&header[12..16], b"VP8 " | b"VP8L" | b"VP8X")
                    && chunk_size > 0
                    && chunk_size as usize <= payload.len()
            }
        }
    }

    fn export(
        &self,
        body: &InvokeBody,
        choose_file: impl FnOnce(&str, &[&str]) -> Option<FilePath>,
    ) -> Result<bool, String> {
        let InvokeBody::Raw(bytes) = body else {
            return Err("无效的导出数据".into());
        };
        // The first extension is also the default in the Windows save dialog.
        let (name, extensions): (_, &[&str]) = match self {
            Self::Png => ("PNG", &["png"]),
            Self::Jpeg => ("JPEG", &["jpg", "jpeg"]),
            Self::WebP => ("WebP", &["webp"]),
        };
        if !self.matches(bytes) {
            return Err(format!("导出数据不是 {name}"));
        }
        let Some(file) = choose_file(name, extensions) else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        if !has_extension(&path, extensions) {
            return Err(format!("请使用 .{} 文件扩展名", extensions.join(" 或 .")));
        }
        atomic_write(&path, bytes, name).map_err(|e| format!("保存失败：{e}"))?;
        Ok(true)
    }
}

// Only the native dialog can supply a destination; IPC carries the encoded bytes alone.
fn save(window: tauri::Window, request: Request<'_>, format: Format) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("此窗口无图片导出权限".into());
    }
    format.export(request.body(), |name, extensions| {
        window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(format!("Pixel Studio.{}", extensions[0]))
            .add_filter(name, extensions)
            .blocking_save_file()
    })
}

#[tauri::command]
pub async fn save_png(window: tauri::Window, request: Request<'_>) -> Result<bool, String> {
    save(window, request, Format::Png)
}

#[tauri::command]
pub async fn save_jpeg(window: tauri::Window, request: Request<'_>) -> Result<bool, String> {
    save(window, request, Format::Jpeg)
}

#[tauri::command]
pub async fn save_webp(window: tauri::Window, request: Request<'_>) -> Result<bool, String> {
    save(window, request, Format::WebP)
}

#[cfg(test)]
mod tests {
    use super::{Format::*, *};
    use crate::atomic_write::test_support::TestDirectory;
    use std::{fs, path::Path};

    const PNG: &[u8] = include_bytes!("../icons/icon.png");
    // 1×1 JPEG and WebP fixtures encoded with Pillow.
    const JPEG: &[u8] = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\
        \xff\xdb\x00\x43\x00\x08\x06\x06\x07\x06\x05\x08\x07\x07\x07\x09\x09\x08\x0a\x0c\
        \x14\x0d\x0c\x0b\x0b\x0c\x19\x12\x13\x0f\x14\x1d\x1a\x1f\x1e\x1d\x1a\x1c\x1c\x20\
        \x24\x2e\x27\x20\x22\x2c\x23\x1c\x1c\x28\x37\x29\x2c\x30\x31\x34\x34\x34\x1f\x27\
        \x39\x3d\x38\x32\x3c\x2e\x33\x34\x32\xff\xc0\x00\x0b\x08\x00\x01\x00\x01\x01\x01\
        \x11\x00\xff\xc4\x00\x14\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\
        \x00\x00\x00\x08\xff\xc4\x00\x14\x10\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\
        \x00\x00\x00\x00\x00\x00\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00\x3f\xbf\xff\xd9";
    const WEBP: &[u8] = b"RIFF\x1a\0\0\0WEBPVP8L\x0e\0\0\0/\0\0\0\0\x07\x10\x11\xfd\x0fDD\xff\x03";

    fn write(format: &Format, path: &Path, bytes: &[u8]) -> Result<bool, String> {
        format.export(&InvokeBody::Raw(bytes.to_vec()), |_, _| {
            Some(FilePath::Path(path.to_owned()))
        })
    }

    #[test]
    fn export_creates_and_replaces_unicode_destinations_without_trailing_bytes() {
        for (format, filename, bytes) in [
            (Png, "相册 1.PNG", PNG),
            (Jpeg, "相册 2.JPG", JPEG),
            (Jpeg, "相册 3.JpEg", JPEG),
            (WebP, "相册 4.WEBP", WEBP),
        ] {
            let dir = TestDirectory::create();
            let path = dir.0.join(filename);
            assert_eq!(write(&format, &path, bytes), Ok(true));
            assert_eq!(fs::read(&path).unwrap(), bytes);
            fs::write(&path, vec![0; bytes.len() + 1]).unwrap();
            assert_eq!(write(&format, &path, bytes), Ok(true));
            assert_eq!(fs::read(&path).unwrap(), bytes);
            assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
        }
    }

    #[test]
    fn each_format_offers_its_own_filter_and_allows_cancel() {
        for (format, bytes, label, allowed) in [
            (Png, PNG, "PNG", &["png"][..]),
            (Jpeg, JPEG, "JPEG", &["jpg", "jpeg"][..]),
            (WebP, WEBP, "WebP", &["webp"][..]),
        ] {
            let result = format.export(&InvokeBody::Raw(bytes.to_vec()), |name, extensions| {
                assert_eq!((name, extensions), (label, allowed));
                None
            });
            assert_eq!(result, Ok(false));
        }
    }

    #[test]
    fn invalid_or_mismatched_input_never_opens_a_dialog() {
        for (format, name, valid, wrong, other) in [
            (Png, "PNG", PNG, JPEG, WEBP),
            (Jpeg, "JPEG", JPEG, PNG, WEBP),
            (WebP, "WebP", WEBP, PNG, JPEG),
        ] {
            let export = |body| format.export(&body, |_, _| panic!("unexpected dialog"));
            assert_eq!(export(InvokeBody::default()), Err("无效的导出数据".into()));
            for invalid in [
                &[][..],
                &valid[1..],
                &valid[..valid.len() - 1],
                wrong,
                other,
            ] {
                assert_eq!(
                    export(InvokeBody::Raw(invalid.to_vec())),
                    Err(format!("导出数据不是 {name}"))
                );
            }
        }
    }

    #[test]
    fn webp_requires_consistent_riff_size_webp_type_and_image_chunk() {
        for index in [0, 4, 8, 12, 19] {
            let mut bytes = WEBP.to_vec();
            bytes[index] ^= 1;
            assert!(!WebP.matches(&bytes));
        }
        for len in 0..=20 {
            assert!(!WebP.matches(&WEBP[..len]));
        }
        let opaque = b"RIFF$\0\0\0WEBPVP8 \x18\0\0\0\
            \x30\x01\0\x9d\x01*\x01\0\x01\0\x01@&%\xa4\0\x03p\0\xfe\xfd6h\0";
        let transparent = b"RIFF@\0\0\0WEBPVP8X\x0a\0\0\0\x10\0\0\0\0\0\0\0\0\0\
            ALPH\x02\0\0\0\0\0VP8 \x18\0\0\0\
            \x30\x01\0\x9d\x01*\x01\0\x01\0\x01@&%\xa4\0\x03p\0\xfe\xfd6h\0";
        assert!(WebP.matches(opaque));
        assert!(WebP.matches(transparent));
    }

    #[test]
    fn incorrect_extensions_preserve_existing_files() {
        let dir = TestDirectory::create();
        for (format, bytes, filename) in [
            (Png, PNG, "image.png.exe"),
            (Png, PNG, ".png"),
            (Png, PNG, "png"),
            (Png, PNG, "photo.jpeg"),
            (Jpeg, JPEG, "导出.webp"),
            (WebP, WEBP, "导出.png"),
        ] {
            let path = dir.0.join(filename);
            fs::write(&path, b"previous image").unwrap();
            assert!(write(&format, &path, bytes)
                .unwrap_err()
                .contains("文件扩展名"));
            assert_eq!(fs::read(&path).unwrap(), b"previous image");
        }
        assert!(!has_extension(Path::new("image.png/child"), &["png"]));
    }

    #[cfg(windows)]
    #[test]
    fn png_export_preserves_the_old_file_when_windows_denies_replacement() {
        use std::os::windows::fs::OpenOptionsExt;

        let dir = TestDirectory::create();
        let destination = dir.0.join("保留旧图.png");
        fs::write(&destination, b"previous image").unwrap();
        // Allow direct writes, but withhold FILE_SHARE_DELETE to block replacement.
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(0x01 | 0x02)
            .open(&destination)
            .unwrap();
        assert!(write(&Png, &destination, PNG)
            .unwrap_err()
            .starts_with("保存失败："));
        drop(lock);
        assert_eq!(fs::read(&destination).unwrap(), b"previous image");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
        write(&Png, &destination, PNG).unwrap();
        assert_eq!(fs::read(&destination).unwrap(), PNG);
    }
}
