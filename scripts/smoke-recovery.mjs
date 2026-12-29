import { Buffer } from 'node:buffer'
import { execFile, spawn } from 'node:child_process'
import console from 'node:console'
import { once } from 'node:events'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { chromium, expect } from '@playwright/test'
import { PNG } from 'pngjs'

if (process.platform !== 'win32' || basename(process.argv[2] ?? '') !== 'pixel-studio.exe') {
  throw Error(
    'Usage on Windows: node scripts/smoke-recovery.mjs src-tauri/target/release/pixel-studio.exe',
  )
}

const executable = await realpath(process.argv[2])
if (basename(executable) !== 'pixel-studio.exe') throw Error('Unexpected editor executable')
const timeout = 20000
const grant = { name: 'synthetic.pixproj', token: 'recovery-test-only' }
const editorEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^WEBVIEW2_/i.test(key)),
)
const tempRoot = await realpath(tmpdir())
const profile = await mkdtemp(join(tempRoot, 'pixel-recovery-'))
let browserFolder

async function checkTempDirectory() {
  if (dirname(profile) !== tempRoot || (await realpath(profile)) !== profile) {
    throw Error('Unexpected temporary profile path; refusing to use or remove it')
  }
}

async function editorCommand(app, action) {
  if (app.exitCode !== null || app.signalCode !== null || app.killed) {
    throw Error('Test editor is not running')
  }
  const command = `
    $ErrorActionPreference = 'Stop'
    $editor = Get-Process -Id ${app.pid}
    $child = Get-CimInstance Win32_Process -Filter 'ProcessId = ${app.pid} AND ParentProcessId = ${process.pid}' -Property ProcessId
    if (!$child -or $editor.Path -ne $env:PIXEL_SMOKE_EXE) { throw 'Unexpected editor process' }
    ${action}
  `
  const { stdout } = await promisify(execFile)(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, timeout, env: { ...editorEnv, PIXEL_SMOKE_EXE: executable } },
  )
  return stdout.trim()
}

async function connect(app, port) {
  await editorCommand(
    app,
    `while (!$editor.HasExited) {
      $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue
      if ($listener) {
        $children = Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${app.pid}' -Property ProcessId,Name
        $webviews = $children | Where-Object { $_.Name -eq 'msedgewebview2.exe' }
        if ($webviews.ProcessId -notcontains $listener.OwningProcess) { throw 'Unexpected WebView2 listener' }
        exit 0
      }
      Start-Sleep -Milliseconds 200
    }
    throw 'Editor exited during startup'`,
  )
  return chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout })
}

async function checkProfile(browser) {
  const session = await browser.newBrowserCDPSession()
  const result = await session.send('Browser.getBrowserCommandLine')
  await session.detach()
  const prefix = '--user-data-dir='
  const folders = result.arguments.filter((arg) => arg.startsWith(prefix))
  const folder = folders[0]?.slice(prefix.length).replaceAll(/\x22/g, '')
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

async function runEditor(recovering, test, closeNormally = false) {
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
  const interrupt = () => running() && app.kill('SIGKILL')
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
    await page.waitForURL(/^https?:\/\/tauri\.localhost\//)
    await page.evaluate(installSaveProbe, { recovering, grant })
    const result = await test(page, app)
    if (!running() || app.killed) throw Error('Editor exited before the end of the test')
    if (closeNormally) await verifyClose(page, app)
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

function installSaveProbe({ recovering, grant }) {
  const { window, navigator, Response, Headers } = globalThis
  const ipc = (command) => window.__TAURI_INTERNALS__.convertFileSrc(command, 'ipc')
  const originalFetch = window.fetch.bind(window)
  const capture = { saves: [], png: null, closeRequests: 0, discard: false }
  window.recoverySmoke = capture
  Object.defineProperty(navigator, 'clipboard', { value: undefined })
  const reply = (value) =>
    new Response(JSON.stringify(value), {
      headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' },
    })
  window.fetch = async (url, options) => {
    if (url === ipc('recovery_smoke_probe')) return reply('intercepted')
    if (url === ipc('plugin:window|destroy') && capture.failDestroy) {
      capture.failDestroy = false
      return new Response(JSON.stringify('模拟窗口关闭失败'), {
        headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'error' },
      })
    }
    if (url === ipc('plugin:dialog|message')) {
      capture.closeRequests++
      return reply(capture.discard ? '丢弃并退出' : '继续编辑')
    }
    if (url === ipc('save_project')) {
      const header = new Headers(options.headers).get('x-pixel-project-token')
      capture.saves.push(header === null ? 'none' : header === grant.token ? 'test' : 'unexpected')
      return reply(recovering ? null : grant)
    }
    if (url === ipc('save_png')) {
      capture.png = new Uint8Array(options.body)
      return reply(true)
    }
    return originalFetch(url, options)
  }
}

async function saveShortcut(page, shortcut) {
  const probe = await page.evaluate(() => {
    const { document, window } = globalThis
    document.activeElement?.blur()
    return window.__TAURI_INTERNALS__.invoke('recovery_smoke_probe', new Uint8Array([1]))
  })
  expect(probe, 'Native save interception must be active').toBe('intercepted')
  await page.keyboard.press(shortcut)
}

const dirty = (page) => page.getByText('未保存', { exact: true })
const idle = (page) => expect(page.locator('.operation')).toHaveCount(0, { timeout })

async function saved(page) {
  await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout })
  const stamp = await draftTime(page)
  expect(stamp, 'Saved status without a committed draft').not.toBeNull()
  return stamp
}

function draftTime(page) {
  return page.evaluate(
    async ({ grant, timeout }) => {
      const { AbortSignal, indexedDB, Blob } = globalThis
      const records = await new Promise((resolve, reject) => {
        const deadline = AbortSignal.timeout(timeout)
        deadline.onabort = () => reject(Error('Draft read timed out'))
        const request = indexedDB.open('pixel-studio')
        request.onupgradeneeded = () => request.transaction.abort()
        request.onblocked = () => reject(Error('Draft database is blocked'))
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const database = request.result
          try {
            const transaction = database.transaction('drafts', 'readonly')
            const read = transaction.objectStore('drafts').getAll('current', 1)
            transaction.oncomplete = () => resolve(read.result)
            transaction.onabort = () => reject(transaction.error ?? Error('Draft read aborted'))
          } catch (error) {
            reject(error)
          } finally {
            database.close()
          }
        }
      })
      if (!records.length) return null
      const [draft] = records
      if (
        draft?.version !== 2 ||
        draft.name !== grant.name ||
        !Number.isSafeInteger(draft.savedAt) ||
        !(draft.blob instanceof Blob) ||
        !draft.blob.size
      ) {
        throw Error('Invalid or unexpected synthetic draft')
      }
      if (
        JSON.stringify(draft).includes(grant.token) ||
        (await draft.blob.text()).includes(grant.token)
      ) {
        throw Error('The synthetic save grant was persisted in the draft')
      }
      return draft.savedAt
    },
    { grant, timeout },
  )
}

async function verifyClose(page, app) {
  async function requestClose() {
    await editorCommand(app, `if (!$editor.CloseMainWindow()) { throw 'Close request failed' }`)
  }

  const stamp = await saved(page)
  await requestClose()
  await page.waitForFunction(() => globalThis.recoverySmoke.closeRequests === 1)
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  expect(await draftTime(page)).toBe(stamp)
  await page.evaluate(() => {
    const { IDBObjectStore, DOMException, recoverySmoke } = globalThis
    recoverySmoke.discard = true
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      if (this.name !== 'drafts' || key !== 'current') return remove.call(this, key)
      IDBObjectStore.prototype.delete = remove
      throw new DOMException('Simulated deletion failure', 'AbortError')
    }
  })
  await requestClose()
  await expect(page.locator('.notice')).toContainText('已取消关闭', { timeout })
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  expect(await draftTime(page)).toBe(stamp)
  await brightness(page, '-50', '-60')
  const edited = await saved(page)
  expect(edited).not.toBe(stamp)
  await page.evaluate(() => {
    globalThis.recoverySmoke.failDestroy = true
  })
  await requestClose()
  await expect(page.locator('.notice')).toContainText('关闭失败', { timeout })
  await idle(page)
  expect(await saved(page)).not.toBe(edited)
  await brightness(page, '-60', '-50')
  await saved(page)
  await requestClose()
  await expect.poll(() => app.exitCode, { timeout }).toBe(0)
  console.log(
    'Native close: cancel, cleanup and destroy failures, continued editing and discard passed',
  )
}

async function saveProject(page, expected) {
  await saveShortcut(page, 'Control+s')
  await expect
    .poll(() => page.evaluate(() => globalThis.recoverySmoke.saves), { timeout })
    .toEqual(expected)
  await idle(page)
}

async function exportPng(page, factor) {
  await page.evaluate(() => {
    globalThis.recoverySmoke.png = null
  })
  await saveShortcut(page, 'Control+e')
  await page.waitForFunction(() => globalThis.recoverySmoke.png !== null)
  await idle(page)
  const bytes = await page.evaluate(() => Array.from(globalThis.recoverySmoke.png))
  const image = PNG.sync.read(Buffer.from(bytes))
  expect([image.width, image.height]).toEqual([1920, 1080])
  const pixel = (column, row) => {
    const offset = 4 * (row * image.width + column)
    return Array.from(image.data.subarray(offset, offset + 4))
  }
  expect(pixel(0, 0)[3]).toBe(0)
  expect(pixel(960, 540)).toEqual([128 * factor, 64 * factor, 32 * factor, 255])
  expect(pixel(840, 490)).toEqual([32 * factor, 112 * factor, 96 * factor, 255])
  return image
}

async function checkPixels(page, reference) {
  const image = await exportPng(page, 0.5)
  expect(image.data.equals(reference.data), 'Exported PNG pixels differ from the draft').toBe(true)
}

async function brightness(page, before, after) {
  await page.keyboard.press('Control+a')
  const field = page.getByLabel('亮度', { exact: true })
  if (!(await field.isVisible()))
    await page.getByRole('button', { name: '调整', exact: true }).click()
  await expect(field).toHaveValue(before)
  await field.fill(after)
  await field.press('Enter')
  await expect(field).toHaveValue(after)
  await expect(dirty(page)).toBeVisible()
}

async function verifyEmpty(page) {
  await expect(page.locator('.ps-shell[aria-busy=false]')).toBeVisible({ timeout })
  await expect(page.locator('.draft-status')).toHaveAttribute('data-kind', 'idle')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(dirty(page)).toHaveCount(0)
  expect(await draftTime(page)).toBeNull()
}

async function simultaneousLaunches() {
  // A second profile may start its own editor, even while the first one is minimized.
  const other = await mkdtemp(join(profile, 'other-'))
  const pair = [other, other + '\\.'].map((folder) =>
    spawn(executable, [], {
      cwd: other,
      windowsHide: true,
      stdio: 'ignore',
      env: { ...editorEnv, WEBVIEW2_USER_DATA_FOLDER: folder },
    }),
  )
  try {
    const signal = globalThis.AbortSignal.timeout(timeout)
    const result = await Promise.race(pair.map((child) => once(child, 'exit', { signal })))
    expect(result[0]).toBe(0)
    const running = pair.filter((child) => child.exitCode === null)
    expect(running).toHaveLength(1)
    await editorCommand(
      running[0],
      `
      while (!$editor.HasExited) {
        $editor.Refresh()
        if ($editor.MainWindowHandle -ne [IntPtr]::Zero) { exit 0 }
        Start-Sleep -Milliseconds 100
      }
      throw 'Independent profile did not open an editor'
    `,
    )
    console.log('Simultaneous launches in a separate profile opened one editor')
  } finally {
    for (const child of pair) {
      if (child.exitCode === null && child.signalCode === null && child.kill()) {
        await once(child, 'exit', { signal: globalThis.AbortSignal.timeout(timeout) })
      }
    }
  }
}

async function verifyRelaunch(page, app, stamp) {
  const windowApi = `
    Add-Type -Name Native -Namespace PixelSmoke -MemberDefinition @'
      [System.Runtime.InteropServices.DllImport("user32.dll")]
      public static extern bool ShowWindowAsync(System.IntPtr hwnd, int command);
      [System.Runtime.InteropServices.DllImport("user32.dll")]
      public static extern bool IsIconic(System.IntPtr hwnd);
      [System.Runtime.InteropServices.DllImport("user32.dll")]
      public static extern uint GetWindowThreadProcessId(System.IntPtr hwnd, out uint pid);
'@
  `
  const original = await editorCommand(
    app,
    `${windowApi}
    $hwnd = $editor.MainWindowHandle
    if ($hwnd -eq [IntPtr]::Zero -or $editor.MainWindowTitle -ne 'Pixel Studio') { throw 'Missing editor window' }
    [void][PixelSmoke.Native]::ShowWindowAsync($hwnd, 6)
    while (![PixelSmoke.Native]::IsIconic($hwnd)) { Start-Sleep -Milliseconds 50 }
    $hwnd.ToString()
  `,
  )
  if (!/^\d+$/.test(original)) throw Error('Unexpected editor handle')
  const sameWindow = `${windowApi}
    $hwnd = [IntPtr]${original}
    [uint32]$owner = 0
    [void][PixelSmoke.Native]::GetWindowThreadProcessId($hwnd, [ref]$owner)
    if ($owner -ne $editor.Id) { throw 'Original window changed' }
  `
  await editorCommand(
    app,
    `${sameWindow}
    if (![PixelSmoke.Native]::IsIconic($hwnd)) { throw 'Test editor did not stay minimized' }
  `,
  )
  await simultaneousLaunches()
  await editorCommand(
    app,
    `${sameWindow}
    if (![PixelSmoke.Native]::IsIconic($hwnd)) { throw 'Other profile restored the test editor' }
  `,
  )
  // A regression can open a real second editor. Only stop our own child handle.
  const second = spawn(executable, [], {
    cwd: profile,
    windowsHide: true,
    stdio: 'ignore',
    env: { ...editorEnv, WEBVIEW2_USER_DATA_FOLDER: profile },
  })
  try {
    await once(second, 'spawn')
    try {
      const [code] = await once(second, 'exit', { signal: globalThis.AbortSignal.timeout(8000) })
      expect(code).toBe(0)
    } catch (error) {
      if (second.exitCode === null) {
        await editorCommand(
          second,
          `if ($editor.MainWindowHandle -ne [IntPtr]::Zero) { throw 'Second editor window opened' }`,
        )
      }
      throw error
    }
  } finally {
    if (second.exitCode === null && second.signalCode === null && second.kill()) {
      await once(second, 'exit', { signal: globalThis.AbortSignal.timeout(timeout) })
    }
  }
  await editorCommand(
    app,
    `${sameWindow}
    while ([PixelSmoke.Native]::IsIconic($hwnd)) { Start-Sleep -Milliseconds 50 }
  `,
  )
  await expect(dirty(page)).toBeVisible()
  expect(await saved(page)).toBe(stamp)
  await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('-50')
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('-25')
  await expect(dirty(page)).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('-50')
  await expect(dirty(page)).toBeVisible()
  console.log('Second launch restored the first editor, draft, dirty state and history intact')
}

async function createDraft(page, app) {
  await verifyEmpty(page)
  await expect(page.locator('canvas.upper-canvas')).toBeVisible({ timeout })
  await page.evaluate(async () => {
    const { document, DataTransfer, File, ClipboardEvent } = globalThis
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 200
    const context = canvas.getContext('2d')
    context.fillStyle = '#804020'
    context.fillRect(0, 0, 300, 200)
    context.fillStyle = '#207060'
    context.fillRect(10, 20, 40, 60)
    const data = new DataTransfer()
    const blob = await new Promise((done) => canvas.toBlob(done))
    data.items.add(new File([blob], 'recovery.png', { type: 'image/png' }))
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await expect(page.locator('[data-layer]')).toHaveCount(1, { timeout })
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  await saveProject(page, ['none'])
  await expect(dirty(page)).toHaveCount(0)
  await brightness(page, '0', '-25')
  await saved(page)
  await saveProject(page, ['none', 'test'])
  await expect(dirty(page)).toHaveCount(0)
  expect(await draftTime(page)).toBeNull()
  await brightness(page, '-25', '-50')
  const reference = await exportPng(page, 0.5)
  await verifyRelaunch(page, app, await saved(page))
  const stamp = await saved(page)
  await expect(dirty(page)).toBeVisible()
  console.log('Committed draft verified after a simulated project save; forcing editor exit')
  return { reference, stamp }
}

async function verifyRecovery(page, { reference, stamp }) {
  const dialog = page.getByRole('dialog')
  const restore = dialog.getByRole('button', { name: '恢复草稿', exact: true })
  await expect(restore).toBeVisible({ timeout })
  await expect(dialog).toContainText(grant.name)
  expect(await draftTime(page)).toBe(stamp)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await restore.click()
  await expect(restore).toBeHidden({ timeout })
  await expect(page.locator('[data-layer]')).toHaveCount(1, { timeout })
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  await checkPixels(page, reference)
  expect(await saved(page)).toBe(stamp)
  await saveProject(page, ['none'])
  expect(await draftTime(page)).toBe(stamp)
  await expect(dirty(page)).toBeVisible()
  await brightness(page, '-50', '0')
  await exportPng(page, 1)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('-50')
  await checkPixels(page, reference)
  await expect(dirty(page)).toBeVisible()
}

try {
  const draft = await runEditor(false, createDraft)
  console.log('Test editor stopped; restarting with the same isolated WebView2 profile')
  await runEditor(true, (page) => verifyRecovery(page, draft), true)
  await runEditor(false, verifyEmpty)
} finally {
  await checkTempDirectory()
  await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 })
}
console.log('WebView2 recovery passed: unsaved, no reused grant, editable, undo and PNG pixels')
