#![cfg_attr(
    not(any(debug_assertions, feature = "ci-smoke")),
    windows_subsystem = "windows"
)]

mod atomic_write;
mod image_export;
#[cfg(windows)]
mod instance;
mod project;

use std::path::Path;
use tauri::{DragDropEvent, WindowEvent};
use tauri_plugin_fs::FsExt;

fn has_extension(path: &Path, allowed: &[&str]) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| allowed.iter().any(|kind| kind.eq_ignore_ascii_case(ext)))
}

#[cfg(feature = "ci-smoke")]
#[tauri::command]
fn smoke_result(result: String) {
    println!("WebView2 check: {result}");
    std::process::exit(if result == "3840x2160" { 0 } else { 1 });
}

fn main() {
    #[cfg(windows)]
    let Some((_guard, marker)) = instance::enter().expect("无法检查 Pixel Studio 编辑窗口") else {
        return;
    };
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.setup(move |app| {
        use tauri::Manager;
        let main = app.get_webview_window("main").ok_or("缺少编辑窗口")?;
        instance::register(main.hwnd()?.0, &marker)?;
        Ok(())
    });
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
            image_export::save_png,
            image_export::save_jpeg,
            image_export::save_webp,
            project::open_project,
            project::activate_project,
            project::autosave_project,
            project::save_project,
            smoke_result
        ]);
    #[cfg(not(feature = "ci-smoke"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        image_export::save_png,
        image_export::save_jpeg,
        image_export::save_webp,
        project::open_project,
        project::activate_project,
        project::autosave_project,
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
