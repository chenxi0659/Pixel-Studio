import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { lstat, mkdtemp, realpath, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { chromium, expect } from '@playwright/test'

export const timeout = 20000
const editorUrl = /^https?:\/\/tauri\.localhost\//

// The tests dispatch their own untrusted ClipboardEvents with in-memory DataTransfer objects.
function disableClipboard() {
  Object.defineProperty(globalThis.navigator, 'clipboard', { value: undefined })
  const blockSystemEvent = (event) => {
    if (!event.isTrusted) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  for (const type of ['copy', 'cut', 'paste'])
    globalThis.addEventListener(type, blockSystemEvent, true)
}

export async function checkEditorPage(page) {
  await expect(page).toHaveURL(editorUrl)
  await page.evaluate(() => {
    const { navigator, isTauri } = globalThis
    if (!isTauri || !Object.hasOwn(navigator, 'clipboard') || navigator.clipboard !== undefined) {
      throw Error('Expected a native test page with the system clipboard disabled')
    }
  })
}

// One profile per invocation. Recovery may restart the editor inside the same profile.
export async function createWebView() {
  if (
    process.platform !== 'win32' ||
    process.argv.length !== 3 ||
    basename(process.argv[2]) !== 'pixel-studio.exe'
  ) {
    throw Error(
      `Usage on Windows: node scripts/${basename(process.argv[1])} src-tauri/target/release/pixel-studio.exe`,
    )
  }
  const executable = await realpath(process.argv[2])
  if (basename(executable) !== 'pixel-studio.exe') throw Error('Unexpected editor executable')
  const editorEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(WEBVIEW2_|PIXEL_SMOKE_)/i.test(key)),
  )
  const tempRoot = await realpath(tmpdir())
  if (!/^[A-Za-z]:\\/.test(tempRoot)) throw Error('Expected a local TEMP path')
  const profile = await mkdtemp(join(tempRoot, 'pixel-webview-'))
  const original = await lstat(profile, { bigint: true })
  let browserFolder

  async function checkTempDirectory() {
    const current = await lstat(profile, { bigint: true })
    if (
      dirname(profile) !== tempRoot ||
      !current.isDirectory() ||
      current.dev !== original.dev ||
      current.ino !== original.ino ||
      (await realpath(profile)) !== profile
    ) {
      throw Error('Unexpected temporary profile path; refusing to use or remove it')
    }
  }

  async function cleanup() {
    await checkTempDirectory()
    await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 })
  }

  async function editorCommand(app, action) {
    if (app.exitCode !== null || app.signalCode !== null || app.killed) {
      throw Error('Test editor is not running')
    }
    const command = `
      $ErrorActionPreference = 'Stop'
      $editor = Get-Process -Id ${app.pid}
      $child = Get-CimInstance Win32_Process -Filter 'ProcessId = ${app.pid} AND ParentProcessId = ${process.pid}' -Property ProcessId
      if (!$child -or $editor.HasExited -or $editor.Path -ne $env:PIXEL_SMOKE_EXE) { throw 'Unexpected editor process' }
      ${action}
    `
    const { stdout } = await promisify(execFile)(
      join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout, env: { ...editorEnv, PIXEL_SMOKE_EXE: executable } },
    )
    return stdout.trim()
  }

  async function connect(app, port) {
    // Releasing the ephemeral port before spawn makes checking the listener's owner essential.
    await editorCommand(
      app,
      `while (!$editor.HasExited) {
        $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue
        if ($listener) {
          $owner = [int]$listener.OwningProcess
          $browser = Get-CimInstance Win32_Process -Filter "ProcessId=$owner AND ParentProcessId=${app.pid}" -Property Name
          if ($browser.Name -ne 'msedgewebview2.exe') { throw 'Unexpected WebView2 listener' }
          exit 0
        }
        Start-Sleep -Milliseconds 200
      }
      throw 'Editor exited during startup'`,
    )
    return chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout, noDefaults: true })
  }

  async function checkProfile(browser) {
    await checkTempDirectory()
    const session = await browser.newBrowserCDPSession()
    const result = await session.send('Browser.getBrowserCommandLine')
    await session.detach()
    const prefix = '--user-data-dir='
    const folders = result.arguments.filter((arg) => arg.startsWith(prefix))
    const folder = folders[0]?.slice(prefix.length).replaceAll('"', '')
    if (
      folders.length !== 1 ||
      !isAbsolute(folder) ||
      !['', 'EBWebView'].includes(relative(profile, folder)) ||
      relative(folder, await realpath(folder)) ||
      (browserFolder && relative(browserFolder, folder))
    ) {
      throw Error('Refusing to automate a WebView2 profile outside the temporary test directory')
    }
    browserFolder = folder
  }

  async function runEditor(test, closeEditor) {
    await checkTempDirectory()
    const server = createServer()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const port = server.address().port
    await new Promise((done) => server.close(done))
    const app = spawn(executable, [], {
      cwd: profile,
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...editorEnv,
        WEBVIEW2_USER_DATA_FOLDER: profile,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--enable-automation --remote-debugging-port=${port}`,
      },
    })
    await once(app, 'spawn')
    const running = () => app.exitCode === null && app.signalCode === null
    const interrupt = () => running() && !app.killed && app.kill('SIGKILL')
    async function forceStop() {
      if (!app.killed && !interrupt()) throw Error('Failed to stop the test editor')
      await once(app, 'exit', { signal: globalThis.AbortSignal.timeout(timeout) })
    }
    process.once('SIGINT', interrupt)
    let browser
    try {
      browser = await connect(app, port)
      await checkProfile(browser)
      const context = browser.contexts()[0]
      const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout }))
      page.setDefaultTimeout(timeout)
      await page.waitForURL(editorUrl)
      if (!running() || app.killed) throw Error('Test editor exited during startup')
      await page.addInitScript(disableClipboard)
      await page.evaluate(disableClipboard)
      await checkEditorPage(page)
      const result = await test(page, app)
      if (!running() || app.killed) throw Error('Editor exited before the end of the test')
      if (closeEditor) await closeEditor(page, app)
      else await forceStop()
      return result
    } finally {
      process.off('SIGINT', interrupt)
      try {
        if (running()) await forceStop()
        if (browser) await expect.poll(() => browser.isConnected(), { timeout }).toBe(false)
      } finally {
        await browser?.close()
      }
    }
  }

  return { executable, editorEnv, profile, editorCommand, runEditor, cleanup }
}
