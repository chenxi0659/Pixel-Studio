# Private helper for smoke-export-windows.mjs. No foreground, clipboard or keyboard operations.
$ErrorActionPreference = 'Stop'
$editorId = [int]$env:PIXEL_SMOKE_EDITOR
$port = [int]$env:PIXEL_SMOKE_PORT
if ($editorId -le 0 -or $port -lt 1 -or $port -gt 65535) { throw 'Missing editor PID or test port' }
$parentId = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -Property ParentProcessId).ParentProcessId
$child = Get-CimInstance Win32_Process -Filter "ProcessId=$editorId AND ParentProcessId=$parentId" -Property ProcessId
if (!$child) { throw 'Refusing to automate a process outside this test' }
$editor = Get-Process -Id $editorId
if ($editor.HasExited -or $editor.Name -ne 'pixel-studio' -or $editor.Path -ne $env:PIXEL_SMOKE_EXE) {
    throw 'Refusing to automate a process outside this test'
}

if (!$env:PIXEL_SMOKE_OUTPUT) {
    # Check the loopback listener before Playwright connects. The WebView2 profile is checked in JS.
    while (!$editor.HasExited) {
        $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        if ($listener) {
            $owner = [int]$listener.OwningProcess
            $browser = Get-CimInstance Win32_Process -Filter "ProcessId=$owner AND ParentProcessId=$editorId" -Property Name
            if ($browser.Name -ne 'msedgewebview2.exe') { throw 'Unexpected WebView2 listener' }
            exit 0
        }
        Start-Sleep -Milliseconds 200
    }
    throw 'Editor exited during startup'
}

$root = Get-Item -LiteralPath $env:TEMP
if ($root.FullName -ne (Get-Location).Path -or $root.Name -cnotmatch '^pixel-export-[a-zA-Z0-9]{6}$' -or
    ($root.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    $env:PIXEL_SMOKE_OUTPUT -cnotmatch '\A(layers|cancel-mosaic\.png|mosaic-input[12]\.png|(area|selection)\.(png|jpg|webp)|autosave-[ab]\.pixproj)\z') {
    throw 'Unexpected export directory or filename'
}
$destination = Join-Path $root.FullName $env:PIXEL_SMOKE_OUTPUT
if($env:PIXEL_SMOKE_OUTPUT -like 'mosaic-input*'){
  if (!(Test-Path -LiteralPath $destination -PathType Leaf) -or ((Get-Item -LiteralPath $destination).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Expected test input'}
} elseif(Test-Path -LiteralPath $destination){throw 'Refusing to replace a file'}

$folderMode = $env:PIXEL_SMOKE_OUTPUT -ceq 'layers'
if ($folderMode) { New-Item -ItemType Directory -Path $destination -ErrorAction Stop | Out-Null }

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

public static class ExportDialog {
    const string User32 = "user32.dll";
    const int GW_OWNER = 4, IDOK = 1, WM_SETTEXT = 12, WM_GETTEXT = 13, BM_CLICK = 245;
    delegate bool Visit(IntPtr window, IntPtr param);
    [DllImport(User32)] static extern bool EnumThreadWindows(int thread, Visit callback, IntPtr param);
    [DllImport(User32)] static extern bool EnumChildWindows(IntPtr parent, Visit callback, IntPtr param);
    [DllImport(User32)] static extern int GetWindowThreadProcessId(IntPtr window, out int pid);
    [DllImport(User32)] static extern IntPtr GetWindow(IntPtr window, int relation);
    [DllImport(User32)] static extern int GetDlgCtrlID(IntPtr window);
    [DllImport(User32)] static extern bool IsWindowVisible(IntPtr window);
    [DllImport(User32)] static extern bool IsWindowEnabled(IntPtr window);
    [DllImport(User32)] static extern bool IsChild(IntPtr parent, IntPtr child);
    [DllImport(User32, CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);
    [DllImport(User32, CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr window, int message, IntPtr length,
        [In, Out] StringBuilder text, int flags, int timeout, out IntPtr result);

    static bool Owns(Process editor, IntPtr window) {
        int pid;
        return window != IntPtr.Zero && GetWindowThreadProcessId(window, out pid) != 0 &&
            pid == editor.Id && !editor.HasExited;
    }

    static bool Matches(Process editor, IntPtr window, string name) {
        var actual = new StringBuilder(64);
        return Owns(editor, window) && IsWindowVisible(window) && IsWindowEnabled(window) &&
            GetClassName(window, actual, actual.Capacity) > 0 && actual.ToString() == name;
    }

    static void Send(Process editor, IntPtr window, int message, StringBuilder text) {
        IntPtr result;
        var length = message == WM_GETTEXT ? (IntPtr)text.Capacity : IntPtr.Zero;
        if (!Owns(editor, window) ||
            SendMessageTimeout(window, message, length, text, 2, 5000, out result) == IntPtr.Zero ||
            (message == WM_SETTEXT && result == IntPtr.Zero)) {
            throw new InvalidOperationException("Save dialog message failed");
        }
    }

    static string ReadEdit(Process editor, IntPtr window) {
        var value = new StringBuilder(1024);
        Send(editor, window, WM_GETTEXT, value);
        return value.ToString();
    }

    public static string TrySave(Process editor, string path, bool folder) {
        // Only enumerate windows of our own editor threads. Reject ambiguous matches.
        editor.Refresh();
        var windows = new List<IntPtr>();
        Visit collect = (window, param) => { windows.Add(window); return true; };
        foreach (ProcessThread thread in editor.Threads)
            EnumThreadWindows(thread.Id, collect, IntPtr.Zero);
        var dialog = windows.SingleOrDefault(w => Matches(editor, w, "#32770") &&
            Owns(editor, GetWindow(w, GW_OWNER)));
        if (dialog == IntPtr.Zero) return "owned file dialog";

        windows.Clear();
        EnumChildWindows(dialog, collect, IntPtr.Zero);
        var button = windows.SingleOrDefault(w => Matches(editor, w, "Button") && GetDlgCtrlID(w) == IDOK);
        if (button == IntPtr.Zero) return "Save button";
        if (folder && ReadEdit(editor, dialog) != "选择保存位置，将自动新建图层文件夹") return "layer folder picker";
        var opening = Path.GetFileName(path).StartsWith("mosaic-input");
        var expected = "Pixel Studio" + Path.GetExtension(path);
        var edit = windows.SingleOrDefault(w => {
            if (!Matches(editor, w, "Edit")) return false;
            if (folder) return true; // Single visible Edit in the verified owned folder dialog.
            var initial = ReadEdit(editor, w);
            if(opening) return initial.Length == 0;
            return initial == expected || initial == "Pixel Studio";
        });
        if (edit == IntPtr.Zero) return "filename edit with the expected default";

        if (Path.GetFileName(path) == "cancel-mosaic.png") {
            var owner = GetWindow(dialog, GW_OWNER);
            var cancel = windows.SingleOrDefault(w => Matches(editor, w, "Button") && GetDlgCtrlID(w) == 2);
            if (!Owns(editor, owner) || cancel == IntPtr.Zero || !IsChild(dialog, cancel))
                return "owned cancel button";
            // Request close on the isolated test editor while its native save is pending.
            Send(editor, owner, 0x0010, null);
            System.Threading.Thread.Sleep(300);
            if (!Owns(editor, owner) || !Matches(editor, cancel, "Button") || !IsChild(dialog, cancel))
                throw new InvalidOperationException("Editor closed during save");
            Send(editor, cancel, BM_CLICK, null);
            return null;
        }
        Send(editor, edit, WM_SETTEXT, new StringBuilder(path));
        if (!Matches(editor, dialog, "#32770") || !Owns(editor, GetWindow(dialog, GW_OWNER)) ||
            !IsChild(dialog, edit) || !IsChild(dialog, button) || GetDlgCtrlID(button) != IDOK ||
            !Matches(editor, button, "Button") || File.Exists(path) != opening ||
            (opening && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) || Directory.Exists(path) != folder ||
            (folder && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) ||
            (File.GetAttributes(Path.GetDirectoryName(path)) & FileAttributes.ReparsePoint) != 0 ||
            ReadEdit(editor, edit) != path) {
            throw new InvalidOperationException("Refusing to confirm an unverified destination");
        }
        Send(editor, button, BM_CLICK, null);
        return null;
    }
}
'@

$deadline = [DateTime]::UtcNow.AddSeconds(12)
do {
    if ($editor.HasExited) { throw 'Editor exited before saving' }
    $waiting = [ExportDialog]::TrySave($editor, $destination, $folderMode)
    if (!$waiting) { exit 0 }
    Start-Sleep -Milliseconds 150
} while ([DateTime]::UtcNow -lt $deadline)
throw "Timed out waiting for $waiting in the test editor"
