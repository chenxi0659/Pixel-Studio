import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { chromium, expect } from '@playwright/test'
import { PNG } from 'pngjs'

if (process.platform !== 'win32' || basename(process.argv[2] ?? '') !== 'pixel-studio.exe') {
  throw Error(
    'Usage on Windows: node scripts/smoke-recovery.mjs src-tauri/target/release/pixel-studio.exe',
  )
}

const executable = resolve(process.argv[2])
const timeout = 20000
const tempRoot = await realpath(tmpdir())
const profile = await mkdtemp(join(tempRoot, 'pixel-recovery-'))

async function connect(app, endpoint) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (app.exitCode !== null || app.signalCode !== null)
      throw Error('Editor exited during startup')
    const ready = await fetch(`${endpoint}/json/version`, {
      redirect: 'error',
      signal: AbortSignal.timeout(1000),
    }).then(
      (response) => response.ok,
      () => false,
    )
    if (ready) return chromium.connectOverCDP(endpoint, { timeout })
    await delay(200)
  }
  throw Error('WebView2 did not start')
}

async function checkProfile(browser) {
  const session = await browser.newBrowserCDPSession()
  const result = await session.send('Browser.getBrowserCommandLine')
  await session.detach()
  const prefix = '--user-data-dir='
  const folder = result.arguments.find((arg) => arg.startsWith(prefix))?.slice(prefix.length)
  if (!folder || !['', 'EBWebView'].includes(relative(profile, folder.replaceAll(/\x22/g, '')))) {
    throw Error('Refusing to automate a WebView2 profile outside the temporary test directory')
  }
}

async function runEditor(recovering, test, closeNormally = false) {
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
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--enable-automation --remote-debugging-port=${port}`,
    },
  })
  await once(app, 'spawn')
  const running = () => app.exitCode === null && app.signalCode === null
  const interrupt = () => running() && app.kill('SIGKILL')
  process.once('SIGINT', interrupt)
  let browser
  try {
    browser = await connect(app, `http://127.0.0.1:${port}`)
    await checkProfile(browser)
    const context = browser.contexts()[0]
    const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout }))
    page.setDefaultTimeout(timeout)
    await page.waitForURL(/^https?:\/\/tauri\.localhost\//)
    await page.evaluate(installSaveProbe, recovering)
    const result = await test(page)
    if (!running() || app.killed) throw Error('Editor exited before the end of the test')
    if (closeNormally) await verifyClose(page, app)
    return result
  } finally {
    process.off('SIGINT', interrupt)
    try {
      if (running()) {
        if (!app.killed && !app.kill('SIGKILL')) throw Error('Failed to stop the test editor')
        await once(app, 'exit', { signal: AbortSignal.timeout(timeout) })
      }
      if (browser) await expect.poll(() => browser.isConnected(), { timeout }).toBe(false)
    } finally {
      await browser?.close()
    }
  }
}

function installSaveProbe(recovering) {
  const ipc = (command) => window.__TAURI_INTERNALS__.convertFileSrc(command, 'ipc')
  const originalFetch = window.fetch.bind(window)
  const grant = { name: 'synthetic.pixproj', token: 'recovery-test-only' }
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
      const header = options.headers.get('x-pixel-project-token')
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
    document.activeElement?.blur()
    return window.__TAURI_INTERNALS__.invoke('recovery_smoke_probe', new Uint8Array([1]))
  })
  expect(probe, 'Native save interception must be active').toBe('intercepted')
  await page.keyboard.press(shortcut)
}

const dirty = (page) => page.getByText('未保存', { exact: true })
const idle = (page) => expect(page.locator('.operation')).toHaveCount(0, { timeout })
const saved = (page) =>
  expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout })

function draftTime(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('pixel-studio')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const database = request.result
          const transaction = database.transaction('drafts')
          const record = transaction.objectStore('drafts').get('current')
          transaction.oncomplete = () => resolve(record.result?.savedAt ?? null)
          transaction.onabort = () => reject(transaction.error)
          database.close()
        }
      }),
  )
}

async function verifyClose(page, app) {
  async function requestClose() {
    if (app.exitCode !== null || app.signalCode !== null) throw Error('Test editor is not running')
    await promisify(execFile)(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$editor = Get-Process -Id ${app.pid} -ErrorAction Stop; if ($editor.ProcessName -ne 'pixel-studio' -or !$editor.CloseMainWindow()) { exit 1 }`,
      ],
      { windowsHide: true, timeout },
    )
  }

  await saved(page)
  const stamp = await draftTime(page)
  expect(stamp).not.toBeNull()
  await requestClose()
  await page.waitForFunction(() => window.recoverySmoke.closeRequests === 1)
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  expect(await draftTime(page)).toBe(stamp)
  await page.evaluate(() => {
    window.recoverySmoke.discard = true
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
  await saved(page)
  expect(await draftTime(page)).not.toBe(stamp)
  await page.evaluate(() => {
    window.recoverySmoke.failDestroy = true
  })
  await requestClose()
  await expect(page.locator('.notice')).toContainText('关闭失败', { timeout })
  await idle(page)
  await saved(page)
  expect(await draftTime(page)).not.toBeNull()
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
    .poll(() => page.evaluate(() => window.recoverySmoke.saves), { timeout })
    .toEqual(expected)
  await idle(page)
}

async function exportPng(page, center) {
  await page.evaluate(() => {
    window.recoverySmoke.png = null
  })
  await saveShortcut(page, 'Control+e')
  await page.waitForFunction(() => window.recoverySmoke.png !== null)
  await idle(page)
  const bytes = await page.evaluate(() => Array.from(window.recoverySmoke.png))
  const image = PNG.sync.read(Buffer.from(bytes))
  const offset = 4 * (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2))
  expect(Array.from(image.data.subarray(offset, offset + 4))).toEqual(center)
  return image
}

async function checkPixels(page, reference) {
  const image = await exportPng(page, [64, 32, 16, 255])
  expect([image.width, image.height]).toEqual([reference.width, reference.height])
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

async function createDraft(page) {
  await expect(page.locator('canvas.upper-canvas')).toBeVisible({ timeout })
  await idle(page)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await page.evaluate(async () => {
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
  expect(await draftTime(page)).not.toBeNull()
  await saveProject(page, ['none', 'test'])
  await expect(dirty(page)).toHaveCount(0)
  expect(await draftTime(page)).toBeNull()
  await brightness(page, '-25', '-50')
  const reference = await exportPng(page, [64, 32, 16, 255])
  await saved(page)
  await expect(dirty(page)).toBeVisible()
  console.log('Draft saved after a granted project save; forcing editor exit')
  return reference
}

async function verifyRecovery(page, reference) {
  const restore = page.getByRole('button', { name: '恢复草稿', exact: true })
  await expect(restore).toBeVisible({ timeout })
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await restore.click()
  await expect(restore).toBeHidden({ timeout })
  await expect(page.locator('[data-layer]')).toHaveCount(1, { timeout })
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  await checkPixels(page, reference)
  const stamp = await draftTime(page)
  await saveProject(page, ['none'])
  expect(await draftTime(page)).toBe(stamp)
  await expect(dirty(page)).toBeVisible()
  await brightness(page, '-50', '0')
  await exportPng(page, [128, 64, 32, 255])
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('-50')
  await checkPixels(page, reference)
  await expect(dirty(page)).toBeVisible()
}

try {
  const reference = await runEditor(false, createDraft)
  console.log('Test editor stopped; restarting with the same isolated WebView2 profile')
  await runEditor(true, (page) => verifyRecovery(page, reference), true)
  await runEditor(false, async (page) => {
    await expect(page.locator('.ps-shell[aria-busy=false]')).toBeVisible({ timeout })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await draftTime(page)).toBeNull()
  })
} finally {
  if (dirname(profile) !== tempRoot || (await realpath(profile)) !== profile) {
    throw Error('Unexpected temporary profile path; refusing cleanup')
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 })
}
console.log('WebView2 recovery passed: unsaved, no reused grant, editable, undo and PNG pixels')
