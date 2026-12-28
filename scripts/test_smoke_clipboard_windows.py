"""Windows + Pillow: test the clipboard guard without opening a real clipboard."""

from contextlib import nullcontext
import ctypes as c
from ctypes import wintypes as w
import importlib.util
from pathlib import Path
from subprocess import TimeoutExpired
import unittest
from unittest.mock import ANY, Mock, call, patch


PID, BROWSER = 55, 77
TEST_WINDOW, OTHER_WINDOW = 101, 102


def window_pid(hwnd, output):
    c.cast(output, c.POINTER(w.DWORD))[0] = {TEST_WINDOW: PID, OTHER_WINDOW: PID + 1}[hwnd]
    return 1


class ClipboardGuardTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).with_name('smoke-clipboard-windows.py')
        spec = importlib.util.spec_from_file_location('clipboard_smoke', path)
        self.smoke = smoke = importlib.util.module_from_spec(spec)
        # Replace both DLLs before import: the script binds some APIs at module scope.
        with patch.object(c, 'WinDLL', side_effect=lambda name, **kw: Mock(name=name)):
            spec.loader.exec_module(smoke)
        self.addCleanup(c.set_last_error, c.get_last_error())
        smoke.subprocess = Mock()
        smoke.wait.return_value = smoke.WAIT_TIMEOUT
        smoke.name = Mock(return_value='Service-Test')
        smoke.read_png = Mock(return_value=b'png')
        self.user = smoke.user
        self.user.GetClipboardOwner.return_value = TEST_WINDOW
        self.user.GetWindowThreadProcessId.side_effect = window_pid
        self.user.CountClipboardFormats.return_value = 0

        self.events = Mock()
        self.user.OpenClipboard = self.events.open
        self.user.CloseClipboard = self.events.close
        self.user.EmptyClipboard = self.events.clear
        self.elapsed = 0
        smoke.time = Mock()
        smoke.time.monotonic.side_effect = lambda: self.elapsed
        smoke.time.sleep = self.events.sleep
        self.events.sleep.side_effect = self.advance

    def advance(self, seconds):
        self.assertGreater(seconds, 0)
        self.elapsed += seconds
        self.assertLessEqual(self.elapsed, 90, 'clipboard retry exceeded its time budget')

    def verify(self, *, cleanup_only=False):
        self.smoke.verify_clipboard(PID, BROWSER, cleanup_only=cleanup_only)

    def assert_untouched(self):
        self.smoke.read_png.assert_not_called()
        self.events.clear.assert_not_called()
        self.events.sleep.assert_not_called()
        self.events.close.assert_called_once_with()

    def test_foreign_owner(self):
        self.user.GetClipboardOwner.return_value = OTHER_WINDOW
        with self.assertRaises(RuntimeError):
            self.verify()
        self.assert_untouched()

    def test_ownerless_data(self):
        self.user.GetClipboardOwner.return_value = 0
        self.user.CountClipboardFormats.return_value = 1
        with self.assertRaises(RuntimeError):
            self.verify(cleanup_only=True)
        self.assert_untouched()

    def test_failed_owner_query_is_not_an_empty_clipboard(self):
        def denied():
            c.set_last_error(5)
            return 0

        self.user.GetClipboardOwner.side_effect = denied
        with self.assertRaises(OSError):
            self.verify()
        self.assert_untouched()

    def test_owner_changed_after_read(self):
        self.user.GetClipboardOwner.side_effect = [TEST_WINDOW, OTHER_WINDOW]
        with self.assertRaises(RuntimeError):
            self.verify()
        self.smoke.read_png.assert_called_once_with()
        self.events.clear.assert_not_called()
        self.events.close.assert_called_once_with()

    def test_owner_process_exited_before_cleanup(self):
        alive = self.smoke.WAIT_TIMEOUT
        self.smoke.wait.side_effect = [alive, alive, 0]
        with self.assertRaises(RuntimeError):
            self.verify(cleanup_only=True)
        self.assert_untouched()

    def test_cleanup_waits_unlocked_for_late_write_without_reading(self):
        self.events.open.side_effect = [False, True, True]
        self.user.GetClipboardOwner.side_effect = [0, TEST_WINDOW, TEST_WINDOW]
        self.verify(cleanup_only=True)
        self.smoke.read_png.assert_not_called()
        self.assertEqual(self.events.mock_calls, [
            call.open(None), call.sleep(ANY),
            call.open(None), call.close(), call.sleep(ANY),
            call.open(None), call.clear(), call.close(),
        ])

    def test_read_failure_survives_failed_cleanup(self):
        original = ValueError('PNG read failed')
        self.smoke.read_png.side_effect = original
        self.events.clear.side_effect = OSError('clear failed')
        with self.assertRaises(ValueError) as caught:
            self.verify()
        self.assertIs(caught.exception, original)
        self.events.clear.assert_called_once_with()
        self.events.close.assert_called_once_with()
        if hasattr(original, 'add_note'):
            self.assertIn('clear failed', ' '.join(original.__notes__))

    def test_empty_cleanup_stops_retrying(self):
        self.user.GetClipboardOwner.return_value = 0
        self.verify(cleanup_only=True)
        self.assertGreaterEqual(self.elapsed, 30)  # Allow the full editor write timeout.
        self.assertLess(self.elapsed, 35)
        self.assertEqual(self.events.open.call_count, self.events.close.call_count)
        self.smoke.read_png.assert_not_called()
        self.events.clear.assert_not_called()

    def test_failed_close_aborts_retry(self):
        self.user.GetClipboardOwner.return_value = 0
        self.events.close.return_value = False
        with self.assertRaises(OSError):
            self.verify(cleanup_only=True)
        self.assert_untouched()

    def test_interactive_station_rejected_before_open(self):
        self.smoke.name.return_value = 'WinSta0'
        with self.assertRaisesRegex(RuntimeError, 'window station'):
            self.verify(cleanup_only=True)
        self.events.open.assert_not_called()

    def test_job_configuration_failure_closes_handle_before_launch(self):
        smoke = self.smoke
        smoke.kernel.CreateJobObjectW.return_value = 42
        smoke.kernel.SetInformationJobObject.return_value = False
        with self.assertRaises(OSError), smoke.editor_job():
            self.fail('Unprotected editor job accepted')
        smoke.close.assert_called_once_with(42)
        smoke.kernel.CreateProcessW.assert_not_called()

    def failed_launch(self, update_succeeds):
        def initialize(attributes, count, flags, size):
            c.cast(size, c.POINTER(c.c_size_t))[0] = 64
            return attributes is not None

        kernel = self.smoke.kernel
        kernel.InitializeProcThreadAttributeList.side_effect = initialize
        kernel.UpdateProcThreadAttribute.return_value = update_succeeds
        kernel.CreateProcessW.return_value = False
        with self.assertRaises(OSError):
            self.smoke.launch_editor('editor.exe', 'profile', 'desktop', 42)
        kernel.DeleteProcThreadAttributeList.assert_called_once()

    def test_failed_job_assignment_does_not_launch_unprotected(self):
        self.failed_launch(False)
        self.smoke.kernel.CreateProcessW.assert_not_called()

    def test_failed_process_creation_releases_attributes_without_fallback(self):
        self.failed_launch(True)
        self.smoke.kernel.CreateProcessW.assert_called_once()

    def prepare_runner(self):
        smoke = self.smoke
        smoke.os = Mock(environ={})
        smoke.socket = Mock()
        smoke.socket.socket.return_value = nullcontext(Mock(getsockname=lambda: ('', 1)))
        smoke.isolate = Mock(return_value=('Service-Test', 'desktop', 123))
        smoke.launch_editor = Mock(return_value=Mock(pid=54, thread=30, process=31))
        smoke.find_browser = Mock(return_value=PID)
        smoke.kernel.OpenProcess.return_value = BROWSER
        self.user.GetClipboardOwner.return_value = 0
        return smoke

    def test_browser_outside_job_never_gets_driver_authorization(self):
        smoke = self.prepare_runner()
        smoke.kernel.IsProcessInJob.return_value = True  # The output BOOL stays false.
        smoke.wait.return_value = 0
        with self.assertRaisesRegex(RuntimeError, 'outside the test editor job'):
            smoke.run('editor.exe', 'profile', 42)
        smoke.subprocess.Popen.assert_not_called()
        smoke.kernel.TerminateJobObject.assert_called_once_with(42, 0)
        self.assert_untouched()

    def test_authorized_timeout_cleans_up_in_order_despite_job_failure(self):
        def in_job(process, job, member):
            c.cast(member, c.POINTER(w.BOOL))[0] = True
            return True

        smoke = self.prepare_runner()
        smoke.kernel.IsProcessInJob.side_effect = in_job
        smoke.verify_windows = Mock()
        smoke.Timer = Mock()
        smoke.print = Mock()
        node = Mock()
        node.stdout.readline.return_value = 'ready desktop\n'
        node.poll.return_value = None
        timeout = TimeoutExpired('node', 40)
        node.communicate.side_effect = timeout
        smoke.subprocess.Popen.return_value = nullcontext(node)
        log = Mock()
        node.kill = log.kill
        smoke.verify_clipboard = log.cleanup
        smoke.kernel.TerminateJobObject = log.terminate
        log.terminate.return_value = False
        smoke.wait = log.wait
        log.wait.side_effect = [smoke.WAIT_TIMEOUT, 0, 0]
        smoke.require_empty = log.require_empty
        smoke.close = log.close
        with self.assertRaises(TimeoutExpired) as caught:
            smoke.run('editor.exe', 'profile', 42)
        self.assertIs(caught.exception, timeout)
        if hasattr(timeout, 'add_note'):
            self.assertIn('Terminate editor job', ' '.join(timeout.__notes__))
        self.assertEqual(smoke.verify_windows.call_count, 2)
        node.communicate.assert_called_once_with('copy desktop\n', timeout=40)
        self.assertEqual(log.mock_calls, [
            call.require_empty(), call.require_empty(), call.wait(BROWSER, 0), call.require_empty(),
            call.kill(), call.cleanup(PID, BROWSER, cleanup_only=True), call.terminate(42, 0),
            call.wait(31, 5000), call.wait(BROWSER, 5000), call.require_empty(),
            call.close(BROWSER), call.close(30), call.close(31),
        ])


if __name__ == '__main__':
    unittest.main()
