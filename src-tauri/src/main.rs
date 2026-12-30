#![cfg_attr(
    not(any(debug_assertions, feature = "ci-smoke")),
    windows_subsystem = "windows"
)]

mod atomic_write;
mod image_export;
#[cfg(windows)]
mod instance;
mod layer_export;
mod project;

use std::{
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{webview::PageLoadEvent, DragDropEvent, Manager, WindowEvent};
use tauri_plugin_fs::FsExt;

// A reload returns to draft recovery / startup even when the app process survives.
#[derive(Default)]
struct ImageDrop(AtomicBool);

impl ImageDrop {
    fn on_page_load(&self, label: &str, event: PageLoadEvent) {
        if label == "main" && matches!(event, PageLoadEvent::Started) {
            self.0.store(false, Ordering::Relaxed);
        }
    }

    fn enable(&self, label: &str) -> Result<(), &'static str> {
        if label != "main" {
            return Err("仅主窗口可启用图片拖放");
        }
        self.0.store(true, Ordering::Relaxed);
        Ok(())
    }

    fn accepts(&self, label: &str) -> bool {
        label == "main" && self.0.load(Ordering::Relaxed)
    }
}

#[tauri::command]
fn enable_image_drop(window: tauri::Window) -> Result<(), &'static str> {
    window.state::<ImageDrop>().enable(window.label())
}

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
    let builder = tauri::Builder::default().setup(move |app| {
        #[cfg(windows)]
        let profile = {
            let main = app.get_webview_window("main").ok_or("缺少编辑窗口")?;
            instance::register(main.hwnd()?.0, &marker)?;
            // instance::enter already resolved dev, CI and custom WebView2 folders.
            std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").map(std::path::PathBuf::from)
        };
        #[cfg(not(windows))]
        let profile = app.path().app_local_data_dir().ok().map(|root| {
            if cfg!(feature = "ci-smoke") {
                root.join("ci")
            } else if cfg!(debug_assertions) {
                root.join("dev")
            } else {
                root
            }
        });
        app.manage(project::ProjectAccess::for_profile(profile));
        Ok(())
    });
    builder
        .manage(ImageDrop::default())
        .manage(layer_export::LayerExport::default())
        .on_page_load(|webview, payload| {
            if webview.label() == "main" && matches!(payload.event(), PageLoadEvent::Started) {
                webview.state::<layer_export::LayerExport>().reset();
            }
            webview
                .state::<ImageDrop>()
                .on_page_load(webview.label(), payload.event());
            #[cfg(feature = "ci-smoke")]
            {
                println!("WebView2 navigation: {:?}", payload.event());
                if matches!(payload.event(), PageLoadEvent::Finished) {
                    webview
                        .eval(include_str!("../../scripts/webview-check.js"))
                        .expect("inject check");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            enable_image_drop,
            image_export::save_png,
            image_export::save_jpeg,
            image_export::save_webp,
            layer_export::begin_layer_export,
            layer_export::write_layer_png,
            layer_export::end_layer_export,
            project::open_project,
            project::list_recent_projects,
            project::open_recent_project,
            project::activate_project,
            project::autosave_project,
            project::save_project,
            #[cfg(feature = "ci-smoke")]
            smoke_result,
        ])
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.state::<layer_export::LayerExport>().reset();
            }
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                if !window.state::<ImageDrop>().accepts(window.label()) {
                    return;
                }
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

#[test]
fn only_the_main_editor_can_enable_drops_until_the_next_page_load() {
    let drops = ImageDrop::default();
    assert!(!drops.accepts("main"));
    assert!(drops.enable("other").is_err());
    assert!(!drops.accepts("main"));
    drops.enable("main").unwrap();
    drops.on_page_load("main", PageLoadEvent::Finished);
    drops.on_page_load("other", PageLoadEvent::Started);
    assert!(drops.accepts("main"));
    assert!(!drops.accepts("other"));
    drops.on_page_load("main", PageLoadEvent::Started);
    drops.on_page_load("main", PageLoadEvent::Finished);
    assert!(!drops.accepts("main"));
    drops.enable("main").unwrap();
    assert!(drops.accepts("main"));
}
