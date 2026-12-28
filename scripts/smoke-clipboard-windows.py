"""Exercise the Windows PNG clipboard without using the interactive window station."""

from contextlib import contextmanager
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
from threading import Timer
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
wait = api(kernel, 'WaitForSingleObject', D, H, D)
close = api(kernel, 'CloseHandle', B, H)
WAIT_TIMEOUT = 258


@contextmanager
def cleanup(label):
    # Keep the original test failure (including its traceback) when a finalizer fails too.
    original = sys.exc_info()[1]
    try:
        yield
    except Exception as error:
        if original is None:
            raise
        detail = f'{label}: {error}'
        if hasattr(original, 'add_note'):
            original.add_note(detail)
        else:
            print(detail, file=sys.stderr)


@contextmanager
def session_lock():
    # Desktops in the same logon's non-interactive station share a clipboard.
    mutex = checked(api(kernel, 'CreateMutexW', H, H, B, W)(None, False, r'Local\PixelStudio.ClipboardSmoke'))
    try:
        status = wait(mutex, 0)
        if status == WAIT_TIMEOUT:
            raise RuntimeError('Another clipboard smoke test is running in this session')
        if status not in (0, 0x80):  # WAIT_OBJECT_0 or WAIT_ABANDONED
            raise c.WinError(c.get_last_error())
        try:
            yield
        finally:
            with cleanup('Release session mutex'):
                checked(api(kernel, 'ReleaseMutex', B, H)(mutex))
    finally:
        with cleanup('Close session mutex'):
            checked(close(mutex))


# Python's subprocess.STARTUPINFO omits lpDesktop. Set it explicitly before launching the editor.
class Startup(c.Structure):
    _fields_ = [('cb', D), ('reserved', W), ('desktop', W), ('title', W), ('fields', D * 8),
                ('show', w.WORD), ('reservedSize', w.WORD), ('reservedData', H),
                ('stdin', H), ('stdout', H), ('stderr', H)]


class Process(c.Structure):
    _fields_ = [('process', H), ('thread', H), ('pid', D), ('tid', D)]


class StartupEx(c.Structure):
    _fields_ = [('startup', Startup), ('attributes', H)]


class BasicLimits(c.Structure):
    _fields_ = [('processTime', w.LARGE_INTEGER), ('jobTime', w.LARGE_INTEGER), ('flags', D),
                ('minWorkingSet', c.c_size_t), ('maxWorkingSet', c.c_size_t), ('active', D),
                ('affinity', c.c_size_t), ('priority', D), ('scheduling', D)]


class ExtendedLimits(c.Structure):
    _fields_ = [('basic', BasicLimits), ('ioCounters', w.ULARGE_INTEGER * 6),
                ('memoryLimitsAndPeaks', c.c_size_t * 4)]


@contextmanager
def editor_job():
    # Only this Python process owns the unnamed job. Even a forced runner exit closes it.
    job = checked(api(kernel, 'CreateJobObjectW', H, H, W)(None, None))
    try:
        limits = ExtendedLimits()
        limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        configure = api(kernel, 'SetInformationJobObject', B, H, D, H, D)
        checked(configure(job, 9, c.byref(limits), c.sizeof(limits)))  # JobObjectExtendedLimitInformation
        yield job
    finally:
        with cleanup('Close editor job'):
            checked(close(job))


def launch_editor(exe, profile, desktop, job):
    # Windows 10+: join the job atomically during process creation, before WebView2 can start.
    init = api(kernel, 'InitializeProcThreadAttributeList', B, H, D, D, H)
    size = c.c_size_t()
    init(None, 1, 0, c.byref(size))
    attributes = c.create_string_buffer(checked(size.value))
    checked(init(attributes, 1, 0, c.byref(size)))
    try:
        update = api(kernel, 'UpdateProcThreadAttribute', B, H, D, c.c_size_t, H, c.c_size_t, H, H)
        jobs = (H * 1)(job)
        checked(update(attributes, 0, 0x2000D, jobs, c.sizeof(jobs), None, None))  # JOB_LIST
        startup = StartupEx(Startup(cb=c.sizeof(StartupEx), desktop=desktop), c.addressof(attributes))
        app = Process()
        create = api(kernel, 'CreateProcessW', B, W, W, H, H, B, D, H, W, H, H)
        checked(create(str(exe), c.create_unicode_buffer(f'"{exe}"'), None, None, False,
                       0x80000, None, profile, c.byref(startup), c.byref(app)))  # EXTENDED_STARTUPINFO_PRESENT
        return app
    finally:
        api(kernel, 'DeleteProcThreadAttributeList', None, H)(attributes)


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


def clipboard_query(query):
    c.set_last_error(0)
    result = query()
    if not result and c.get_last_error():
        raise c.WinError(c.get_last_error())
    return result


@contextmanager
def clipboard_access(*, allow_busy=False):
    check_station(current_station())
    if not user.OpenClipboard(None):
        if not allow_busy:
            raise c.WinError(c.get_last_error())
        yield False
        return
    try:
        yield True
    except BaseException:
        with cleanup('Close clipboard'):
            checked(user.CloseClipboard())
        raise
    else:
        checked(user.CloseClipboard())  # A failed close must stop any pending retry.


def require_empty():
    with clipboard_access():
        for query in (user.CountClipboardFormats, api(user, 'GetClipboardOwner', H)):
            if clipboard_query(query):
                raise RuntimeError('Non-interactive clipboard already in use; refusing to overwrite it')


def has_test_owner(browser_pid, browser):
    owner = clipboard_query(api(user, 'GetClipboardOwner', H))
    if not owner:
        if clipboard_query(user.CountClipboardFormats):
            raise RuntimeError('Clipboard contains data with no verified owner; left untouched')
        return False
    pid = D()
    checked(api(user, 'GetWindowThreadProcessId', D, H, H)(owner, c.byref(pid)))
    if pid.value != browser_pid or wait(browser, 0) != WAIT_TIMEOUT:
        raise RuntimeError('Clipboard owner is not the live test WebView2; left untouched')
    return True


def read_png():
    png = checked(api(user, 'RegisterClipboardFormatW', D, W)('PNG'))
    handle = checked(api(user, 'GetClipboardData', H, D)(png))
    length = checked(api(kernel, 'GlobalSize', c.c_size_t, H)(handle))
    if length > 1024 * 1024:
        raise RuntimeError('Unexpected clipboard payload size')
    data = checked(api(kernel, 'GlobalLock', H, H)(handle))
    try:
        return c.string_at(data, length)
    finally:
        api(kernel, 'GlobalUnlock', B, H)(handle)


def verify_clipboard(browser_pid, browser, *, cleanup_only=False):
    # A failed driver can leave a write in flight. Allow the full 30s app timeout plus
    # a small margin for encoding. A successful driver has already observed completion.
    retries = 640 if cleanup_only else 40
    for attempt in range(retries + 1):
        if attempt:
            time.sleep(0.05)
        if wait(browser, 0) != WAIT_TIMEOUT:
            raise RuntimeError('Cannot verify a live test WebView2')
        with clipboard_access(allow_busy=attempt < retries) as opened:
            if not opened:
                continue
            if not has_test_owner(browser_pid, browser):
                if attempt < retries:
                    continue
                if cleanup_only:
                    return
                raise RuntimeError('No PNG written by the test WebView2')
            try:
                if cleanup_only:
                    return
                raw = read_png()
            finally:
                with cleanup('Clear test clipboard'):
                    if not has_test_owner(browser_pid, browser):
                        raise RuntimeError('Lost test clipboard ownership')
                    checked(user.EmptyClipboard())
            break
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


@contextmanager
def ready_driver(port, profile, desktop):
    driver = Path(__file__).with_suffix('.mjs')
    command = ['node', driver, str(port), profile, desktop]
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as node:
        watchdog = Timer(30, node.kill)  # Also bound the blocking read of the ready signal.
        watchdog.start()
        try:
            node.stdin.write(desktop + '\n')
            node.stdin.flush()
            if node.stdout.readline() != f'ready {desktop}\n':
                raise RuntimeError('Missing or invalid copy request from WebView2 driver')
            watchdog.cancel()  # The authorized write has its own deadline in communicate().
            yield node
        finally:
            watchdog.cancel()
            if node.poll() is None:
                node.kill()


def stop_test(job, app, browser, approved):
    errors = []
    try:
        try:
            checked(api(kernel, 'TerminateJobObject', B, H, D)(job, 0))
        except OSError as error:
            errors.append(f'Terminate editor job: {error}')
        for handle, label in [(app.process, 'editor'), (browser, 'WebView2')]:
            if handle and wait(handle, 5000) != 0:
                errors.append(f'Could not confirm test {label} exit within 5 seconds')
        if approved:
            # A final write can race host shutdown. Report any residue; never clear after exit.
            try:
                require_empty()
            except Exception as error:
                errors.append(f'Final clipboard check: {error}')
    finally:
        for handle in (browser, app.thread, app.process):
            if handle and not close(handle):
                errors.append(f'Close test handle: {c.WinError(c.get_last_error())}')
    if errors:
        raise RuntimeError('; '.join(errors))


def run(exe, profile, job):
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
    app = launch_editor(exe, profile, station + '\\' + desktop, job)
    browser = None
    approved = False
    try:
        browser_pid = find_browser(app.pid, port)
        # SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION
        browser = checked(api(kernel, 'OpenProcess', H, D, B, D)(0x101000, False, browser_pid))
        member = B()
        checked(api(kernel, 'IsProcessInJob', B, H, H, H)(browser, job, c.byref(member)))
        if not member.value:
            raise RuntimeError('WebView2 is outside the test editor job')
        verify_windows(desk, desktop, app, browser_pid)
        require_empty()
        print('Verified non-interactive station, test desktop and empty clipboard.', flush=True)
        with ready_driver(port, profile, desktop) as node:
            verify_windows(desk, desktop, app, browser_pid)
            if wait(browser, 0) != WAIT_TIMEOUT:
                raise RuntimeError('Test WebView2 is no longer running')
            require_empty()
            approved = True
            output, _ = node.communicate(f'copy {desktop}\n', timeout=40)
            if node.returncode:
                raise subprocess.CalledProcessError(node.returncode, node.args)
            print(output, end='')
    except BaseException:
        if approved:
            with cleanup('Pending clipboard write'):
                verify_clipboard(browser_pid, browser, cleanup_only=True)
        raise
    else:
        verify_clipboard(browser_pid, browser)
    finally:
        with cleanup('Test shutdown'):
            stop_test(job, app, browser, approved)


if __name__ == '__main__':
    if len(sys.argv) != 2 or Path(sys.argv[1]).name != 'pixel-studio.exe':
        raise SystemExit('Usage: python scripts/smoke-clipboard-windows.py path/to/pixel-studio.exe')
    path = Path(sys.argv[1]).resolve(strict=True)
    directory = tempfile.mkdtemp(prefix='pixel-clipboard-')
    try:
        with session_lock(), editor_job() as job:
            run(path, directory, job)
    finally:
        # WebView2 releases its temporary profile shortly after its host exits.
        with cleanup('Remove test profile'):
            for attempt in range(30):
                try:
                    shutil.rmtree(directory)
                    break
                except PermissionError:
                    if attempt == 29:
                        raise
                    time.sleep(0.2)
