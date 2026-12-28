"""Exercise the Windows PNG clipboard without using the interactive window station."""

import ctypes as c
from ctypes import wintypes as w
import io
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import uuid

from PIL import Image


def api(lib, name, result, *args):
    fn = getattr(lib, name)
    fn.restype = result
    fn.argtypes = args
    return fn


def checked(value):
    if not value:
        raise c.WinError(c.get_last_error())
    return value


user = c.WinDLL('user32', use_last_error=True)
kernel = c.WinDLL('kernel32', use_last_error=True)
H, D, B, W = w.HANDLE, w.DWORD, w.BOOL, w.LPWSTR
current_station = api(user, 'GetProcessWindowStation', H)
thread_desktop = api(user, 'GetThreadDesktop', H, D)
object_info = api(user, 'GetUserObjectInformationW', B, H, D, H, D, H)


# Python's subprocess.STARTUPINFO omits lpDesktop. Set it explicitly before launching the editor.
class Startup(c.Structure):
    _fields_ = [('cb', D), ('reserved', W), ('desktop', W), ('title', W), ('fields', D * 8),
                ('show', w.WORD), ('reservedSize', w.WORD), ('reservedData', H),
                ('stdin', H), ('stdout', H), ('stderr', H)]


class Process(c.Structure):
    _fields_ = [('process', H), ('thread', H), ('pid', D), ('tid', D)]


def name(handle):
    text = c.create_unicode_buffer(256)
    checked(object_info(handle, 2, text, c.sizeof(text), None))
    return text.value


def check_station(handle):
    # UOI_FLAGS: fInherit, fReserved, dwFlags. WSF_VISIBLE indicates an interactive station.
    flags = (D * 3)()
    checked(object_info(handle, 1, flags, c.sizeof(flags), None))
    if flags[2] & 1 or not name(handle).startswith('Service-'):
        raise RuntimeError('Refusing clipboard I/O on an interactive or unknown window station')


def isolate():
    original = name(current_station())
    # NULL lets Windows select the non-interactive station for this logon. No elevation.
    station = checked(api(user, 'CreateWindowStationW', H, W, D, D, H)(None, 0, 0x2f, None))
    check_station(station)
    if original == name(station):
        raise RuntimeError('Test needs a separate window station')
    checked(api(user, 'SetProcessWindowStation', B, H)(station))
    tag = 'Pixel' + uuid.uuid4().hex
    desk = checked(api(user, 'CreateDesktopW', H, W, H, H, D, D, H)(tag, None, None, 0, 0x1ff, None))
    checked(api(user, 'SetThreadDesktop', B, H)(desk))
    check_station(current_station())
    if name(thread_desktop(kernel.GetCurrentThreadId())) != tag:
        raise RuntimeError('Inspector not on the test desktop')
    return name(station), tag, desk


def require_empty():
    check_station(current_station())
    checked(user.OpenClipboard(None))
    try:
        if user.CountClipboardFormats() or api(user, 'GetClipboardOwner', H)():
            raise RuntimeError('Non-interactive clipboard already in use; refusing to overwrite it')
    finally:
        checked(user.CloseClipboard())


def verify_clipboard(browser_pid):
    check_station(current_station())
    png = checked(api(user, 'RegisterClipboardFormatW', D, W)('PNG'))
    checked(user.OpenClipboard(None))
    try:
        owner = checked(api(user, 'GetClipboardOwner', H)())
        pid = D()
        checked(api(user, 'GetWindowThreadProcessId', D, H, H)(owner, c.byref(pid)))
        if pid.value != browser_pid:
            raise RuntimeError('Clipboard owner is not the test WebView2')
        try:
            handle = checked(api(user, 'GetClipboardData', H, D)(png))
            length = checked(api(kernel, 'GlobalSize', c.c_size_t, H)(handle))
            if length > 1024 * 1024:
                raise RuntimeError('Unexpected clipboard payload size')
            data = checked(api(kernel, 'GlobalLock', H, H)(handle))
            try:
                raw = c.string_at(data, length)
            finally:
                api(kernel, 'GlobalUnlock', B, H)(handle)
        finally:
            # The clipboard remains locked and the test browser owns its only contents.
            checked(user.EmptyClipboard())
    finally:
        checked(user.CloseClipboard())
    with Image.open(io.BytesIO(raw), formats=['PNG']) as image:
        if image.size != (128, 64):
            raise RuntimeError(f'Unexpected PNG dimensions: {image.size}')
        rgba = image.convert('RGBA')
        for point, expected in [((0, 0), (0, 0, 0, 0)), ((32, 32), (255, 0, 0, 255)),
                                ((95, 32), (0, 255, 0, 128))]:
            actual = rgba.getpixel(point)
            if actual != expected:
                raise RuntimeError(f'PNG {point}: {actual} differs from {expected}')
    print('Win32 clipboard PNG: 128x64, transparent margin, opaque red and half-alpha green passed')


def find_browser(editor_pid, port):
    script = f'''
        $ErrorActionPreference = 'Stop'
        $deadline = [DateTime]::UtcNow.AddSeconds(15)
        do {{
            $l = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort {port} -State Listen -ErrorAction SilentlyContinue
            if ($l) {{
                $id = [int]$l.OwningProcess
                $child = Get-CimInstance Win32_Process -Filter "ParentProcessId={editor_pid} AND ProcessId=$id"
                if ($child.Name -ne 'msedgewebview2.exe') {{ throw 'Unexpected browser process' }}
                $id
                exit 0
            }}
            Start-Sleep -Milliseconds 100
        }} while ([DateTime]::UtcNow -lt $deadline)
        throw 'No WebView2 for this test'
    '''
    result = subprocess.check_output(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script],
                                     text=True, timeout=25)
    return int(result.strip())


def verify_windows(desk, desktop, app, browser_pid):
    # GetThreadDesktop can deny access to another process's threads even on this desktop.
    # Restrict enumeration to the exact HDESK we created; verify the browser both as a
    # top-level window owner and as the owner of a child inside this Tauri window.
    check_station(current_station())
    if name(desk) != desktop or name(thread_desktop(kernel.GetCurrentThreadId())) != desktop:
        raise RuntimeError('Inspector left the test desktop')
    callback = c.WINFUNCTYPE(B, H, w.LPARAM)
    enum = api(user, 'EnumDesktopWindows', B, H, callback, w.LPARAM)
    children = api(user, 'EnumChildWindows', B, H, callback, w.LPARAM)
    thread = api(user, 'GetWindowThreadProcessId', D, H, H)
    get_class = api(user, 'GetClassNameW', c.c_int, H, W, c.c_int)
    found = set()

    @callback
    def visit(hwnd, child):
        pid = D()
        tid = thread(hwnd, c.byref(pid))
        if tid and pid.value == browser_pid:
            found.add('embedded' if child else 'browser')
        if not child and pid.value == app.pid and tid == app.tid:
            cls = c.create_unicode_buffer(128)
            if get_class(hwnd, cls, len(cls)) and cls.value == 'Tauri Window':
                found.add('editor')
                children(hwnd, visit, 1)
        return True

    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        found.clear()
        checked(enum(desk, visit, 0))
        if found == {'editor', 'browser', 'embedded'}:
            return
        time.sleep(0.1)
    raise RuntimeError(f'Incomplete test desktop window ownership: {sorted(found)}')


def run(exe, profile):
    station, desktop, desk = isolate()
    require_empty()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    for key in list(os.environ):
        if key.upper().startswith('WEBVIEW2_'):
            del os.environ[key]
    os.environ['WEBVIEW2_USER_DATA_FOLDER'] = profile
    os.environ['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = (
        f'--enable-automation --remote-debugging-port={port} --pixel-clipboard-test={desktop}')
    startup = Startup(cb=c.sizeof(Startup), desktop=station + '\\' + desktop)
    app = Process()
    create = api(kernel, 'CreateProcessW', B, W, W, H, H, B, D, H, W, H, H)
    checked(create(str(exe), c.create_unicode_buffer(f'"{exe}"'), None, None, False, 0, None,
                   profile, c.byref(startup), c.byref(app)))
    try:
        browser_pid = find_browser(app.pid, port)
        verify_windows(desk, desktop, app, browser_pid)
        require_empty()
        print('Verified non-interactive station, test desktop and empty clipboard.', flush=True)
        driver = Path(__file__).with_suffix('.mjs')
        subprocess.run(['node', driver, str(port), profile, desktop], check=True, timeout=30,
                       input=desktop + '\n', text=True)
        verify_clipboard(browser_pid)
    finally:
        api(kernel, 'TerminateProcess', B, H, D)(app.process, 0)
        api(kernel, 'WaitForSingleObject', D, H, D)(app.process, 5000)
        close = api(kernel, 'CloseHandle', B, H)
        close(app.thread)
        close(app.process)


if __name__ == '__main__':
    if len(sys.argv) != 2 or Path(sys.argv[1]).name != 'pixel-studio.exe':
        raise SystemExit('Usage: python scripts/smoke-clipboard-windows.py path/to/pixel-studio.exe')
    path = Path(sys.argv[1]).resolve(strict=True)
    directory = tempfile.mkdtemp(prefix='pixel-clipboard-')
    try:
        run(path, directory)
    finally:
        # WebView2 releases its temporary profile shortly after its host exits.
        for attempt in range(30):
            try:
                shutil.rmtree(directory)
                break
            except PermissionError:
                if attempt == 29:
                    raise
                time.sleep(0.2)
