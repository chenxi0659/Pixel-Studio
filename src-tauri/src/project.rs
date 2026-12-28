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
use tauri_plugin_dialog::DialogExt;

use crate::{atomic_write::atomic_write, has_extension};

const MAX_PROJECT_BYTES: u64 = 256 * 1024 * 1024;
const PROJECT_TOKEN: &str = "x-pixel-project-token";
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Clone)]
struct Grant {
    token: String,
    path: PathBuf,
}

#[derive(Default)]
struct Grants {
    active: Option<Grant>,
    candidate: Option<Grant>,
}

impl Grants {
    fn get(&self, token: &str) -> Option<&Grant> {
        [&self.active, &self.candidate]
            .into_iter()
            .flatten()
            .find(|grant| grant.token == token)
    }

    fn choose(&mut self, path: PathBuf) -> Grant {
        let grant = new_grant(path);
        self.candidate = Some(grant.clone());
        grant
    }

    fn keep_active(&mut self, token: Option<&str>) {
        // A canceled or malformed open must leave the frontend's current project writable.
        self.active = token.and_then(|token| self.get(token)).cloned();
        self.candidate = None;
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
    if info.len() == 0 {
        return Err("项目文件为空".into());
    }
    if info.len() > MAX_PROJECT_BYTES {
        return Err("项目文件不能超过 256 MiB".into());
    }
    Ok((file, info.len()))
}

#[tauri::command(rename_all = "camelCase")]
pub async fn open_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
    current_token: Option<String>,
) -> Result<Response, String> {
    check_window(&window)?;
    access.lock()?.keep_active(current_token.as_deref());
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("打开 Pixel Studio 项目")
        .add_filter("Pixel Studio 项目", &["pixproj"])
        .blocking_pick_file()
    else {
        return Ok(Response::new(Vec::<u8>::new()));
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
    let actual = response.len() - offset;
    if actual == 0 {
        return Err("项目文件为空".into());
    }
    if actual as u64 > MAX_PROJECT_BYTES {
        return Err("项目文件不能超过 256 MiB".into());
    }
    access.lock()?.candidate = Some(grant);
    Ok(Response::new(response))
}

#[tauri::command]
pub async fn save_project(
    window: tauri::Window,
    access: tauri::State<'_, ProjectAccess>,
    request: Request<'_>,
) -> Result<Option<serde_json::Value>, String> {
    check_window(&window)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("无效的项目数据".into());
    };
    if !bytes.starts_with(b"PK\x03\x04") {
        return Err("项目数据缺少 ZIP 文件头".into());
    }
    if bytes.len() as u64 > MAX_PROJECT_BYTES {
        return Err("项目文件不能超过 256 MiB".into());
    }
    let selected = request
        .headers()
        .get(PROJECT_TOKEN)
        .map(|value| {
            let token = value.to_str().map_err(|_| "项目保存凭据无效")?;
            access
                .lock()?
                .get(token)
                .cloned()
                .ok_or_else(|| "项目保存凭据已失效，请使用另存为".to_string())
        })
        .transpose()?;

    let grant = if let Some(grant) = selected {
        check_path(&grant.path)?;
        atomic_write(&grant.path, bytes, "项目").map_err(|e| format!("保存项目失败：{e}"))?;
        grant
    } else {
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("保存 Pixel Studio 项目")
            .set_file_name("Pixel Studio.pixproj")
            .add_filter("Pixel Studio 项目", &["pixproj"])
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        check_path(&path)?;
        atomic_write(&path, bytes, "项目").map_err(|e| format!("保存项目失败：{e}"))?;
        access.lock()?.choose(path)
    };

    let result = metadata(&grant);
    let mut grants = access.lock()?;
    grants.active = Some(grant);
    grants.candidate = None;
    Ok(Some(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atomic_write::test_support::TestDirectory;
    use std::fs;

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
    fn failed_or_canceled_open_does_not_revoke_current_project_grant() {
        let mut grants = Grants::default();
        let current = grants.choose(PathBuf::from("current.pixproj"));
        for i in 0..4 {
            grants.keep_active(Some(&current.token));
            grants.choose(PathBuf::from(format!("invalid-{i}.pixproj")));
        }
        grants.keep_active(Some(&current.token));
        assert_eq!(grants.get(&current.token).unwrap().path, current.path);
        assert!(grants.candidate.is_none());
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
