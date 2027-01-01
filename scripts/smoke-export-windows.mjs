import { Buffer } from 'node:buffer'
import { execFile, spawn } from 'node:child_process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative } from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { promisify } from 'node:util'
import { chromium, expect } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from '../tests/enterEditor.ts'

// Native saves are the default. Never silently downgrade a failed disk check to an IPC check.
const mosaic = process.argv[3] === '--mosaic'
const layers = process.argv[3] === '--layers'
const payloadOnly = process.argv[3] === '--payload-only'
const autosave = process.argv[3] === '--autosave'
const recent = process.argv[3] === '--recent'
const materials = process.argv[3] === '--materials'
const fonts = process.argv[3] === '--fonts'
const restart = recent || materials || fonts
if (
  process.platform !== 'win32' ||
  basename(process.argv[2] ?? '') !== 'pixel-studio.exe' ||
  process.argv.length !== (mosaic || layers || payloadOnly || autosave || restart ? 4 : 3)
) {
  throw Error(
    'Usage: node scripts/smoke-export-windows.mjs path/to/pixel-studio.exe [--mosaic|--layers|--payload-only|--autosave|--recent|--materials|--fonts]',
  )
}
const executable = await realpath(process.argv[2])
if (basename(executable) !== 'pixel-studio.exe') throw Error('Unexpected editor executable')
const timeout = 25000
const helper = await readFile(new URL('./smoke-save-dialog.ps1', import.meta.url), 'utf8')
const temp = await realpath(tmpdir())
if (!/^[A-Za-z]:\\/.test(temp) || temp.includes('%'))
  throw Error('Expected a local literal TEMP path')
const root = await mkdtemp(join(temp, 'pixel-export-'))
const rootId = await lstat(root, { bigint: true })
const profile = join(root, 'profile')
let profileId
const env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(WEBVIEW2_|PIXEL_SMOKE_|TEMP$|TMP$)/i.test(key),
    ),
  ),
  TEMP: root,
  TMP: root,
}

async function checkDirectory(path, original) {
  const current = await lstat(path, { bigint: true })
  if (
    !current.isDirectory() ||
    current.dev !== original.dev ||
    current.ino !== original.ino ||
    (await realpath(path)) !== path
  ) {
    throw Error('Unexpected temporary directory; refusing to use or remove it')
  }
}

async function checkRoot() {
  if (dirname(root) !== temp) throw Error('Expected a direct child of TEMP')
  await checkDirectory(root, rootId)
  if (profileId) await checkDirectory(profile, profileId)
}

async function native(app, port, output = '') {
  await checkRoot()
  if (app.exitCode !== null || app.signalCode !== null || app.killed) throw Error('Editor exited')
  // Only static script text goes on the command line. The helper verifies both sibling PIDs.
  try {
    await promisify(execFile)(
      join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', helper],
      {
        cwd: root,
        windowsHide: true,
        timeout,
        env: {
          ...env,
          PIXEL_SMOKE_EXE: executable,
          PIXEL_SMOKE_EDITOR: String(app.pid),
          PIXEL_SMOKE_PORT: String(port),
          PIXEL_SMOKE_OUTPUT: output,
        },
      },
    )
  } catch (error) {
    throw Error(`${output || 'WebView2'}: ${error.stderr?.trim() || error.signal || error.code}`)
  }
}

async function isolatedPage(browser, restarting) {
  const session = await browser.newBrowserCDPSession()
  const result = await session.send('Browser.getBrowserCommandLine')
  await session.detach()
  const prefix = '--user-data-dir='
  const dirs = result.arguments.filter((arg) => arg.startsWith(prefix))
  const folder = dirs[0]?.slice(prefix.length).replaceAll('"', '')
  if (
    dirs.length !== 1 ||
    !isAbsolute(folder) ||
    !['', 'EBWebView'].includes(relative(profile, folder)) ||
    relative(folder, await realpath(folder))
  ) {
    throw Error('Refusing to automate a WebView2 outside the temporary profile')
  }
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout }))
  page.setDefaultTimeout(timeout)
  await page.waitForURL(/^https?:\/\/tauri\.localhost\//)
  await page.evaluate(() => {
    if (!globalThis.isTauri) throw Error('Native export unavailable')
    if (!globalThis.isSecureContext || !navigator.clipboard?.write || !globalThis.ClipboardItem)
      throw Error('WebView2 image clipboard API unavailable')
    Object.defineProperty(globalThis.navigator, 'clipboard', { value: undefined })
  })
  if (restarting) return page
  if (restart)
    await expect(page.getByText('暂无最近项目', { exact: true })).toBeVisible({ timeout })
  await enterEditor(page)
  await expect(page.locator('.ps-shell[aria-busy=false]')).toBeVisible({ timeout })
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(page.getByLabel('画布宽度')).toHaveValue('1920')
  await expect(page.getByLabel('画布高度')).toHaveValue('1080')
  return page
}

// Separate synthetic paste events put both layers at the board center. No system clipboard I/O.
async function addLayer(page, foreground) {
  const source = await page.evaluate(async (front) => {
    const { document, ClipboardEvent, DataTransfer, File } = globalThis
    const canvas = document.createElement('canvas')
    canvas.width = front ? 120 : 240
    canvas.height = front ? 80 : 160
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = front ? '#c86030' : '#204060'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    if (front) ctx.clearRect(40, 20, 40, 40)
    const blob = await new Promise((done) => canvas.toBlob(done))
    const data = new DataTransfer()
    data.items.add(new File([blob], front ? 'front.png' : 'back.png', { type: 'image/png' }))
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, foreground)
  await expect(page.locator('[data-layer]')).toHaveCount(foreground ? 2 : 1, { timeout })
  await expect(page.locator('.operation')).toHaveCount(0)
  return Buffer.from(source)
}

function capturePayload() {
  const { window, Response } = globalThis
  const fetch = window.fetch.bind(window)
  const ipc = (command) => window.__TAURI_INTERNALS__.convertFileSrc(command, 'ipc')
  window.fetch = (url, options) => {
    if (url === ipc(window.expectedCommand)) window.exportPayload = new Uint8Array(options.body)
    else if (url !== ipc('export_smoke_probe')) return fetch(url, options)
    return Promise.resolve(
      new Response('true', {
        headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' },
      }),
    )
  }
  return window.__TAURI_INTERNALS__.invoke('export_smoke_probe', new Uint8Array([1]))
}

async function save(page, app, port, output, format) {
  if (payloadOnly)
    await page.evaluate((command) => (globalThis.expectedCommand = command), format.command)
  await page.getByRole('button', { name: '确认导出', exact: true }).click()
  if (!payloadOnly) await native(app, port, output)
  await expect(page.locator('.notice')).toContainText(`${format.name} 已导出`, { timeout })
  await expect(page.locator('.operation')).toHaveCount(0)
  if (payloadOnly) {
    await page.waitForFunction(() => globalThis.exportPayload?.byteLength)
    const bytes = await page.evaluate(() => {
      const data = Array.from(globalThis.exportPayload)
      globalThis.exportPayload = null
      return data
    })
    return Buffer.from(bytes)
  }
  return readOutput(output)
}

async function readOutput(output) {
  await checkRoot()
  if (basename(output) !== output) throw Error('Expected a test filename')
  const path = join(root, output)
  const file = await lstat(path)
  if (!file.isFile() || file.nlink !== 1 || (await realpath(path)) !== path) {
    throw Error('Unexpected native export destination')
  }
  return readFile(path)
}

async function replaceTestProject() {
  const previous = await readOutput('autosave-a.pixproj')
  const staged = join(root, 'external.pixproj')
  await writeFile(staged, previous, { flag: 'wx' })
  await readOutput('autosave-b.pixproj')
  await rename(staged, join(root, 'autosave-b.pixproj'))
}

const clear = [0, 0, 0, 0]
const white = [255, 255, 255, 255]
const back = [32, 64, 96, 255]
const front = [200, 96, 48, 255]
const formats = [
  { name: 'PNG', extension: 'png', command: 'save_png' },
  { name: 'JPEG', extension: 'jpg', command: 'save_jpeg' },
  { name: 'WebP', extension: 'webp', command: 'save_webp' },
]
const cases = [
  {
    scope: '指定区域',
    stem: 'area',
    size: [120, 100],
    async configure(dialog, format) {
      for (const [name, value] of [
        ['区域宽度', '120'],
        ['区域高度', '80'],
        ['区域 X', '880'],
        ['区域 Y', '490'],
      ]) {
        await dialog.getByLabel(name, { exact: true }).fill(value)
      }
      await dialog.getByLabel('保持比例').uncheck()
      await dialog.getByLabel('导出高度').fill('100')
      await dialog
        .getByRole('button', { name: format === 'JPEG' ? '白色留边' : '透明留边' })
        .click()
    },
    // The front layer starts at board (900, 500). The wider back must not bleed into the bars.
    pixels: [
      [0, 9, clear],
      [0, 10, back],
      [20, 19, back],
      [19, 20, back],
      [20, 20, front],
      [80, 60, back],
      [119, 89, front],
      [119, 90, clear],
    ],
    // Avoid sampling chroma subsampling and compression artifacts at colour boundaries.
    lossy: [
      [60, 3, clear],
      [8, 48, back],
      [42, 49, front],
      [80, 60, back],
      [60, 96, clear],
    ],
  },
  {
    scope: '选中对象',
    stem: 'selection',
    size: [240, 160],
    async configure(dialog) {
      await dialog.getByRole('button', { name: '2×', exact: true }).click()
    },
    // A transparent hole must stay transparent when the unselected back layer is excluded.
    pixels: [
      [4, 4, front],
      [72, 80, front],
      [88, 80, clear],
      [120, 80, clear],
      [120, 128, front],
      [235, 155, front],
    ],
    lossy: [
      [32, 40, front],
      [120, 80, clear],
      [120, 140, front],
    ],
  },
]

async function verifyLossy(page, bytes, output, format, size, points) {
  const jpeg = format === 'JPEG'
  if (jpeg) expect(bytes.toString('hex', 0, 3), output).toBe('ffd8ff')
  else {
    expect(bytes.toString('latin1', 0, 4), output).toBe('RIFF')
    expect(bytes.toString('latin1', 8, 12), output).toBe('WEBP')
  }
  const image = await page.evaluate(
    async ({ data, points }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
      const { width, height } = bitmap
      const ctx = new OffscreenCanvas(width, height).getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return {
        size: [width, height],
        pixels: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)),
      }
    },
    { data: [...bytes], points },
  )
  expect(image.size, output).toEqual(size)
  points.forEach(([x, y, rgba], i) => {
    const expected = jpeg && rgba === clear ? white : rgba
    const actual = image.pixels[i]
    const label = `${output} (${x}, ${y}): ${actual} vs ${expected}`
    expect(actual[3], label).toEqual(expected[3])
    for (let c = 0; c < 3; c++)
      expect(Math.abs(actual[c] - expected[c]), label).toBeLessThanOrEqual(8)
  })
}

async function verifyLayers(page, app, port) {
  await addLayer(page, false)
  await addLayer(page, true)
  const rows = page.locator('[data-layer] .ps-name')
  for (const row of [rows.first(), rows.last()]) {
    await row.dblclick()
    const input = page.getByLabel('图层名称', { exact: true })
    await input.fill('同名.png')
    await input.press('Enter')
  }
  await page.keyboard.press('Control+a')
  await rows.first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '分别导出 PNG' }).click()
  await native(app, port, 'layers')
  await expect(page.locator('.notice')).toContainText('已导出 2 张 PNG', { timeout })
  await checkRoot()
  const folder = join(root, 'layers', 'Pixel Studio 图层')
  if ((await realpath(folder)) !== folder) throw Error('Unexpected layer export path')
  for (const [file, width, height, color] of [
    ['同名.png', 240, 160, back],
    ['同名 (2).png', 120, 80, front],
  ]) {
    const path = join(folder, file)
    const info = await lstat(path)
    if (!info.isFile() || info.nlink !== 1 || (await realpath(path)) !== path)
      throw Error('Unexpected output')
    const image = PNG.sync.read(await readFile(path))
    expect([image.width, image.height]).toEqual([width, height])
    expect([...image.data.subarray(0, 4)]).toEqual(color)
  }
  console.log('Native layer directory, duplicate names and both PNG files passed')
}

async function verifyExports(page, app, port) {
  if (payloadOnly) expect(await page.evaluate(capturePayload)).toBe(true)
  await addLayer(page, false)
  await addLayer(page, true)
  const active = page.locator('[data-layer][data-active=true]')
  await expect(active).toHaveText('front.png')
  for (const format of formats)
    for (const { scope, stem, size, configure, pixels, lossy } of cases) {
      const output = `${stem}.${format.extension}`
      await page.getByRole('button', { name: `导出 ${format.name}`, exact: true }).click()
      const dialog = page.getByRole('dialog', { name: '图片导出设置' })
      await expect(dialog.getByRole('button', { name: format.name, exact: true })).toHaveAttribute(
        'aria-pressed', 'true',
      )
      if (format.name !== 'PNG') await dialog.getByLabel('压缩质量', { exact: true }).fill('94')
      await dialog.getByRole('button', { name: scope, exact: true }).click()
      await configure(dialog, format.name)
      await expect(dialog.getByLabel('导出宽度')).toHaveValue(String(size[0]))
      await expect(dialog.getByLabel('导出高度')).toHaveValue(String(size[1]))
      const bytes = await save(page, app, port, output, format)
      if (format.name === 'PNG') {
        const image = PNG.sync.read(bytes)
        expect([image.width, image.height], output).toEqual(size)
        for (const [x, y, expected] of pixels) {
          const offset = (image.width * y + x) * 4
          const actual = Array.from(image.data.subarray(offset, offset + 4))
          expect(actual, `${output} (${x}, ${y})`).toEqual(expected)
        }
      } else await verifyLossy(page, bytes, output, format.name, size, lossy)
      await expect(active).toHaveText('front.png')
      await expect(page.getByText('未保存', { exact: true })).toBeVisible()
      console.log(
        `${payloadOnly ? 'IPC payload only' : 'Native disk'}: ${output} ${size.join('x')} pixels passed`,
      )
    }
  await page.getByRole('button', { name: '画布属性', exact: true }).click()
  await expect(page.getByLabel('画布宽度')).toHaveValue('1920')
  await expect(page.getByLabel('画布高度')).toHaveValue('1080')
}

async function verifyRecent(page, app, port, saved) {
  const { decodeArchive } = await import('../src/project/archive.ts')
  const first = 'autosave-a.pixproj'
  const second = 'autosave-b.pixproj'
  const moved = 'moved.pixproj'
  const original = saved ? saved.original : await addLayer(page, false)
  const assetId = createHash('sha256').update(original).digest('hex')
  const position = page.getByLabel('位置 X', { exact: true })
  const dirty = page.locator('header').getByText('未保存', { exact: true })

  function checkArchive(bytes, x) {
    const entries = decodeArchive(bytes)
    expect(entries.size).toBe(2)
    const manifest = JSON.parse(Buffer.from(entries.get('project.json')).toString('utf8'))
    expect(manifest).toMatchObject({
      format: 'pixel-studio',
      formatVersion: 2,
      project: { version: 2, layers: [{ assetId, name: 'back.png', x, y: 540 }] },
      assets: [{ id: assetId, name: 'back.png', mime: 'image/png', size: original.length }],
    })
    expect(original.equals(entries.get('assets/' + assetId)), 'Embedded image changed').toBe(true)
    return manifest
  }

  async function checkOrder(names) {
    const list = await page.evaluate(() =>
      globalThis.__TAURI_INTERNALS__.invoke('list_recent_projects'),
    )
    expect(list).toEqual(names.map((name) => ({ id: expect.stringMatching(/\S/), name })))
    expect(new Set(list.map((entry) => entry.id)).size).toBe(names.length)
  }

  if (!saved) {
    async function saveAs(name, shortcut, x) {
      await expect(position).toHaveValue(String(x))
      await expect(dirty).toBeVisible()
      await page.keyboard.press(shortcut)
      await native(app, port, name)
      await expect(page.locator('header')).toContainText(name, { timeout })
      await expect(page.locator('.operation')).toHaveCount(0, { timeout })
      await expect(dirty).toHaveCount(0)
      const bytes = await readOutput(name)
      checkArchive(bytes, x)
      return bytes
    }
    const a = await saveAs(first, 'Control+s', 960)
    // Give B a distinct revision so reopening the wrong document cannot pass as A.
    await page.keyboard.press('ArrowLeft')
    const b = await saveAs(second, 'Control+Shift+s', 959)
    return { original, a, b }
  }

  async function checkMoved() {
    expect(saved.b.equals(await readOutput(moved)), 'Moved B changed').toBe(true)
    await expect(lstat(join(root, second))).rejects.toMatchObject({ code: 'ENOENT' })
  }

  const start = page.getByRole('main', { name: '启动选择' })
  const entries = start.getByRole('button', { name: /autosave-.*\.pixproj/ })
  await expect(entries).toHaveCount(2, { timeout })
  await expect(entries.first()).toHaveAccessibleName(second)
  await expect(page.locator('canvas.upper-canvas')).toHaveCount(0)
  await checkOrder([second, first])
  expect(saved.b.equals(await readOutput(second)), 'B changed across restart').toBe(true)
  await expect(lstat(join(root, moved))).rejects.toMatchObject({ code: 'ENOENT' })
  await rename(join(root, second), join(root, moved))
  await entries.first().click()
  await expect(page.locator('.notice:visible')).toContainText('无法访问最近项目，文件可能已移走', {
    timeout,
  })
  await expect(page.locator('.operation')).toHaveCount(0)
  await expect(start).toBeVisible()
  await expect(page.locator('canvas.upper-canvas')).toHaveCount(0)
  await checkOrder([second, first])
  await checkMoved()
  expect(saved.a.equals(await readOutput(first)), 'A changed before reopening').toBe(true)
  await start.getByRole('button', { name: first, exact: true }).click()
  await expect(page.locator('header')).toContainText(first, { timeout })
  await expect(page.locator('[data-layer]')).toHaveText('back.png')
  await expect(page.locator('.operation')).toHaveCount(0)
  // A manual save also updates recency. Verify activation before any edit or save.
  await checkOrder([first, second])
  await expect(dirty).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await expect(position).toHaveValue('960')
  await page.keyboard.press('ArrowRight')
  await expect(position).toHaveValue('961')
  await expect(dirty).toBeVisible()
  expect(saved.a.equals(await readOutput(first)), 'A changed before manual save').toBe(true)
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('项目已保存', { timeout })
  await expect(dirty).toHaveCount(0)
  await expect(page.locator('.operation')).toHaveCount(0)
  await checkOrder([first, second])
  const expected = checkArchive(saved.a, 960)
  expected.project.layers[0].x = 961
  expect(checkArchive(await readOutput(first), 961)).toEqual(expected)
  await checkMoved()
}

async function verifyMosaic(page, app, port) {
  await page.getByRole('button', { name: '照片马赛克', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '照片马赛克' })
  const click = (name) => dialog.getByRole('button', { name, exact: true }).click()
  for (const [i, label] of ['选择目标图片', '导入照片'].entries()) {
    const png = new PNG({ width: 64, height: 64 })
    for (let j = 0; j < png.data.length; j += 4)
      png.data.set(i ? [80, 90, 180, 255] : [250, 0, 0, 255], j)
    const name = 'mosaic-input' + (i + 1) + '.png'
    await writeFile(join(root, name), PNG.sync.write(png), { flag: 'wx' })
    await click(label)
    await native(app, port, name)
    await expect(dialog).toContainText(i ? '已导入 1 张' : name)
  }
  await click('生成预览')
  await expect(dialog.getByAltText('照片马赛克预览')).toBeVisible()
  await click('导出 PNG')
  await native(app, port, 'cancel-mosaic.png')
  await expect(dialog).toContainText('已取消保存')
  await expect(dialog.getByAltText('照片马赛克预览')).toBeVisible()
  await click('导出 PNG')
  await native(app, port, 'area.png')
  await expect(dialog).toContainText('已保存 PNG')
  const image = PNG.sync.read(await readOutput('area.png'))
  expect([image.width, image.height]).toEqual([2048, 2048])
  expect([...image.data.slice(0, 4)]).toEqual([80, 90, 180, 255])
  await click('关闭')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  console.log('Native mosaic: close guard, cancel, retry and disk PNG pixels passed')
}

async function run(saved) {
  const restarting = !!saved
  await checkRoot()
  if (!restarting) {
    await mkdir(profile)
    profileId = await lstat(profile, { bigint: true })
    await checkRoot()
  }
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  await new Promise((done) => server.close(done))
  const app = spawn(executable, [], {
    cwd: root,
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--enable-automation --remote-debugging-port=${port}`,
    },
  })
  await once(app, 'spawn')
  const stop = () => {
    if (app.exitCode === null && app.signalCode === null && !app.killed) app.kill()
  }
  const exited = once(app, 'exit')
  process.once('SIGINT', stop)
  let browser
  try {
    await native(app, port)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout })
    const page = await isolatedPage(browser, restarting)
    if (mosaic) return await verifyMosaic(page, app, port)
    if (layers) return await verifyLayers(page,app,port)
    if (fonts) {
      const { verifyFonts } = await import('./smoke-fonts.mjs')
      return await verifyFonts(page, saved, (name) => native(app, port, name))
    }
    if (materials) {
      const { verifyMaterials } = await import('./smoke-materials.mjs')
      return await verifyMaterials(page, saved, (name) => native(app, port, name), readOutput)
    }
    if (recent) return await verifyRecent(page, app, port, saved)
    if (autosave) {
      const { verifyAutosave } = await import('./smoke-autosave.mjs')
      await verifyAutosave(
        page,
        await addLayer(page, false),
        (name) => native(app, port, name),
        readOutput,
        replaceTestProject,
      )
    } else await verifyExports(page, app, port)
  } finally {
    process.off('SIGINT', stop)
    stop()
    try {
      await exited
      // Wait for WebView2 to release the shared profile before starting the next editor.
      if (restart && browser)
        await expect.poll(() => browser.isConnected(), { timeout }).toBe(false)
    } finally {
      await browser?.close()
    }
  }
}

try {
  const saved = await run()
  if (restart) await run(saved)
} finally {
  await checkRoot()
  await rm(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 })
}
if (fonts) console.log('Native offline fonts, license, project restart and canvas pixels passed')
if (materials)
  console.log('Native offline material previews, licenses, undo, save and restart passed')
if (recent)
  console.log(
    'Native recent projects: restart, order, moved B, reopened A and saved archive passed',
  )
