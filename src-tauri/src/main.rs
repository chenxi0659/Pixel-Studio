#![cfg_attr(
    not(any(debug_assertions, feature = "ci-smoke")),
    windows_subsystem = "windows"
)]

mod atomic_write;
mod project;

use std::path::Path;
use tauri::{
    ipc::{InvokeBody, Request},
    DragDropEvent, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FsExt;

fn has_extension(path: &Path, allowed: &[&str]) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| allowed.iter().any(|kind| kind.eq_ignore_ascii_case(ext)))
}

// The frontend cannot supply a destination or write to a previously imported file.
#[tauri::command]
async fn save_png(window: tauri::Window, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("无效的导出数据".into());
    };
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("导出数据不是 PNG".into());
    }
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name("Pixel Studio.png")
        .add_filter("PNG", &["png"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    write_png(&path, bytes)?;
    Ok(true)
}

fn write_png(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if !has_extension(path, &["png"]) {
        return Err("请使用 .png 文件扩展名".into());
    }
    atomic_write::atomic_write(path, bytes, "PNG").map_err(|e| format!("保存失败：{e}"))
}

#[cfg(feature = "ci-smoke")]
#[tauri::command]
fn smoke_result(result: String) {
    println!("WebView2 check: {result}");
    std::process::exit(if result == "3840x2160" { 0 } else { 1 });
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(feature = "ci-smoke")]
    let builder = builder
        .on_page_load(|webview, payload| {
            println!("WebView2 navigation: {:?}", payload.event());
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                webview
                    .eval(include_str!("../../scripts/webview-check.js"))
                    .expect("inject check");
            }
        })
        .invoke_handler(tauri::generate_handler![
            save_png,
            project::open_project,
            project::save_project,
            smoke_result
        ]);
    #[cfg(not(feature = "ci-smoke"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        save_png,
        project::open_project,
        project::save_project
    ]);
    builder
        .manage(project::ProjectAccess::default())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                // Plugin-wide automatic scoping would also authorize entire directories.
                for path in paths {
                    if has_extension(path, &["png", "jpg", "jpeg", "webp", "bmp"]) && path.is_file()
                    {
                        let _ = window.fs_scope().allow_file(path);
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("failed to launch Pixel Studio");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atomic_write::test_support::TestDirectory;
    use std::fs;

    const PNG: &[u8] = include_bytes!("../icons/icon.png");

    #[test]
    fn png_export_creates_and_replaces_a_unicode_destination() {
        let dir = TestDirectory::create();
        let destination = dir.0.join("相册 1.PNG");
        write_png(&destination, PNG).unwrap();
        assert_eq!(fs::read(&destination).unwrap(), PNG);

        // A longer existing file must leave no trailing bytes after replacement.
        fs::write(&destination, vec![0; PNG.len() + 1]).unwrap();
        write_png(&destination, PNG).unwrap();
        assert_eq!(fs::read(&destination).unwrap(), PNG);
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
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
        assert!(write_png(&destination, PNG).is_err());
        drop(lock);
        assert_eq!(fs::read(&destination).unwrap(), b"previous image");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
        write_png(&destination, PNG).unwrap();
        assert_eq!(fs::read(&destination).unwrap(), PNG);
    }

    #[test]
    fn only_png_destinations_are_valid() {
        assert!(has_extension(Path::new("相册 1.PNG"), &["png"]));
        for invalid in [
            "image.png.exe",
            ".png",
            "png",
            "image.png/child",
            "photo.jpeg",
        ] {
            assert!(!has_extension(Path::new(invalid), &["png"]));
        }
    }
}
