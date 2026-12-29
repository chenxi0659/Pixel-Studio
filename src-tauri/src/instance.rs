//! Gate startup before Tauri creates any windows. The second launch never loads a WebView.
use sha2::{Digest, Sha256};
use std::{
    env, fs, io,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    path::PathBuf,
    ptr,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{HANDLE, HWND, LPARAM, WAIT_ABANDONED, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::Threading::{CreateMutexW, WaitForSingleObject},
    UI::WindowsAndMessaging::{
        EnumWindows, FlashWindow, GetLastActivePopup, GetPropW, GetWindowThreadProcessId, IsIconic,
        IsWindowVisible, SetForegroundWindow, SetPropW, ShowWindowAsync, SW_RESTORE,
    },
};

fn profile_key(path: PathBuf) -> io::Result<String> {
    fs::create_dir_all(&path)?;
    let normalized = path.canonicalize()?.to_string_lossy().to_lowercase();
    let digest = Sha256::digest(normalized.as_bytes());
    Ok(digest.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn scope() -> io::Result<String> {
    const PROFILE: &str = "WEBVIEW2_USER_DATA_FOLDER";
    let suffix = if cfg!(feature = "ci-smoke") {
        "studio.pixel.editor.ci"
    } else if cfg!(debug_assertions) {
        "studio.pixel.editor.dev"
    } else {
        "studio.pixel.editor"
    };
    let path = match env::var_os(PROFILE).filter(|p| !p.is_empty()) {
        Some(value) => {
            // WebView2 resolves relative profile folders beside the executable, not the cwd.
            let mut base = env::current_exe()?;
            base.pop();
            base.join(value)
        }
        None => dirs::data_local_dir()
            .ok_or_else(|| io::Error::other("缺少本地配置目录"))?
            .join(suffix),
    };
    // Called on the main thread before Tauri initializes WebView2.
    env::set_var(PROFILE, &path);
    profile_key(path)
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain([0]).collect()
}

pub fn register(hwnd: HWND, marker: &[u16]) -> io::Result<()> {
    // Only the editor window carries this profile-specific property, never its title or dialogs.
    if unsafe { SetPropW(hwnd, marker.as_ptr(), std::process::id() as HANDLE) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

struct Search<'a> {
    marker: &'a [u16],
    found: bool,
}

unsafe extern "system" fn activate(hwnd: HWND, param: LPARAM) -> i32 {
    // EnumWindows calls synchronously while the stack-owned Search and marker are alive.
    let search = &mut *(param as *mut Search<'_>);
    let owner = GetPropW(hwnd, search.marker.as_ptr());
    let mut pid = 0;
    if owner.is_null() || GetWindowThreadProcessId(hwnd, &mut pid) == 0 || owner != pid as HANDLE {
        return 1;
    }
    if IsIconic(hwnd) != 0 {
        ShowWindowAsync(hwnd, SW_RESTORE);
    }
    let popup = GetLastActivePopup(hwnd);
    let target = if IsWindowVisible(popup) != 0 {
        popup
    } else {
        hwnd
    };
    if SetForegroundWindow(target) == 0 {
        // Windows can deny focus changes if the user is working in another application.
        FlashWindow(target, 1);
    }
    search.found = true;
    0
}

pub fn enter() -> io::Result<Option<(OwnedHandle, Vec<u16>)>> {
    let key = format!("studio.pixel.editor.{}", scope()?);
    let name = wide(&format!("Local\\{key}"));
    let marker = wide(&key);
    let raw = unsafe { CreateMutexW(ptr::null(), 0, name.as_ptr()) };
    if raw.is_null() {
        return Err(io::Error::last_os_error());
    }
    // The owning main thread holds this non-inheritable mutex for the process lifetime.
    // If it exits while another launch waits, Windows lets that waiter take over.
    let mutex = unsafe { OwnedHandle::from_raw_handle(raw) };
    let start = Instant::now();
    loop {
        match unsafe { WaitForSingleObject(mutex.as_raw_handle(), 50) } {
            WAIT_OBJECT_0 | WAIT_ABANDONED => return Ok(Some((mutex, marker))),
            WAIT_TIMEOUT => (),
            _ => return Err(io::Error::last_os_error()),
        }
        let mut search = Search {
            marker: &marker,
            found: false,
        };
        unsafe { EnumWindows(Some(activate), ptr::addr_of_mut!(search) as LPARAM) };
        if search.found || start.elapsed() >= Duration::from_secs(6) {
            return Ok(None);
        }
    }
}

#[test]
fn profile_aliases_share_a_scope_but_independent_profiles_do_not() {
    use crate::atomic_write::test_support::TestDirectory;
    let a = TestDirectory::create();
    let b = TestDirectory::create();
    let key = profile_key(a.0.clone()).unwrap();
    assert_eq!(key, profile_key(a.0.join(".")).unwrap());
    assert_ne!(key, profile_key(b.0.clone()).unwrap());
}
