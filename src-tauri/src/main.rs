#![cfg_attr(
    not(any(debug_assertions, feature = "ci-smoke")),
    windows_subsystem = "windows"
)]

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
    if !has_extension(&path, &["png"]) {
        return Err("请使用 .png 文件扩展名".into());
    }
    std::fs::write(path, bytes).map_err(|e| format!("保存失败：{e}"))?;
    Ok(true)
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
