import { spawn } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'
import { decodeArchive, encodeArchive } from '../src/project/archive.ts'

// Use a fresh WebView2 profile and a port allocated to this test instance.
const profile = await mkdtemp(join(tmpdir(), 'pixel-webview-'))
const server = createServer()
await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
const port = server.address().port
await new Promise((resolve) => server.close(resolve))
const endpoint = 'http://127.0.0.1:' + port
const app = spawn(resolve(process.argv[2]), [], {
  windowsHide: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port,
  },
})
let browser
try {
  for (let i = 0; i < 100; i++) {
    if (app.exitCode !== null) throw Error('Editor exited with code ' + app.exitCode)
    const ready = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1000) })
      .then((r) => r.ok)
      .catch(() => false)
    if (ready) {
      browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 })
      break
    }
    await delay(300)
  }
  if (!browser) throw Error('WebView2 did not start')
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 15000 }))
  await expect(page.locator('canvas.upper-canvas')).toBeVisible({ timeout: 15000 })
  await page.getByLabel('尺寸预设').click()
  await page.getByRole('menuitem', { name: /4K/ }).click()
  await expect(page.getByLabel('画布宽度')).toHaveValue('3840')
  await expect(page.getByLabel('画布高度')).toHaveValue('2160')
  console.log('WebView2 loaded the editor and switched to 3840x2160')
  await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 300
    c.height = 200
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#804020'
    ctx.fillRect(0, 0, 300, 200)
    const data = new DataTransfer()
    data.items.add(
      new File([await new Promise((resolve) => c.toBlob(resolve))], 'tone.png', {
        type: 'image/png',
      }),
    )
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.getByRole('button', { name: '调整', exact: true }).click()
  const field = page.getByLabel('亮度', { exact: true })
  await field.fill('-50')
  await field.press('Enter')
  const measure = async () =>
    page
      .locator('canvas.lower-canvas')
      .evaluate((c) =>
        Array.from(
          c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1)
            .data,
        ),
      )
  await expect.poll(measure).toEqual([64, 32, 16, 255])
  await page.keyboard.press('Control+z')
  await expect.poll(measure).toEqual([128, 64, 32, 255])
  console.log('4K synthetic import, brightness pixels and undo passed')
  const exposure = page.getByLabel('曝光', { exact: true })
  await exposure.fill('-100')
  await exposure.press('Enter')
  await expect.poll(measure).toEqual([64, 32, 16, 255])
  const temperature = page.getByLabel('色温', { exact: true })
  await temperature.fill('100')
  await temperature.press('Enter')
  const warm = [64, 32, 12, 255]
  await expect.poll(measure).toEqual(warm)
  const monochrome = page.getByRole('button', { name: '黑白', exact: true })
  await monochrome.click()
  await expect.poll(async () => new Set((await measure()).slice(0, 3)).size).toBe(1)
  await monochrome.click()
  await expect.poll(measure).toEqual(warm)
  console.log('4K exposure, temperature and reversible monochrome passed')
  for (const [name, value] of [
    ['锐化', '100'],
    ['模糊', '8'],
  ]) {
    const field = page.getByLabel(name, { exact: true })
    await field.fill(value)
    await field.press('Enter')
    await expect(field).toHaveValue(value)
    await expect.poll(measure).toEqual(warm)
  }
  await page.getByRole('button', { name: '重置调整', exact: true }).click()
  await expect.poll(measure).toEqual([128, 64, 32, 255])
  console.log('4K sharpness, whole-image blur and reset passed')
  await page.keyboard.press('1')
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
  const marginPixel = () =>
    page.locator('canvas.lower-canvas').evaluate((c) => {
      const x = Math.floor(c.width / 2 + (170 * c.width) / c.clientWidth)
      return Array.from(c.getContext('2d').getImageData(x, Math.floor(c.height / 2), 1, 1).data)
    })
  const beforeDecoration = await marginPixel()
  await page.getByRole('button', { name: '装饰', exact: true }).click()
  const padding = page.getByLabel('外边距', { exact: true })
  await padding.fill('40')
  await padding.press('Enter')
  await page.getByRole('button', { name: '纯色', exact: true }).click()
  const background = page.getByLabel('背景颜色 HEX', { exact: true })
  await background.fill('#245986')
  await background.press('Enter')
  await expect.poll(marginPixel).toEqual([36, 89, 134, 255])
  await expect.poll(measure).toEqual([128, 64, 32, 255])
  await page.getByRole('button', { name: '重置装饰', exact: true }).click()
  await expect.poll(marginPixel).toEqual(beforeDecoration)
  console.log('Native decoration, outer padding and reset passed')
  // 1C keeps the image property tab across temporary tools. Select the
  // transform fields explicitly before checking the crop result below.
  await page.getByRole('button', { name: '变换', exact: true }).click()
  await page.getByRole('button', { name: '裁剪', exact: true }).click()
  const applyCrop = page.getByRole('button', { name: '应用裁剪' })
  await expect(applyCrop).toBeVisible()
  const bounds = await page.locator('canvas.upper-canvas').boundingBox()
  const left = Math.floor(bounds.x + bounds.width / 2) - 32
  const top = Math.floor(bounds.y + bounds.height / 2) - 32
  await page.mouse.move(left, top)
  await page.mouse.down()
  await page.mouse.move(left + 64, top + 8, { steps: 4 })
  await page.mouse.up()
  await page.mouse.move(left, top + 8)
  await page.mouse.down()
  await page.mouse.move(left, top + 64, { steps: 4 })
  await page.mouse.up()
  await applyCrop.click()
  await expect(page.getByLabel('图片高度')).toHaveValue('64')
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('图片高度')).toHaveValue('200')
  console.log('Native overlapping crop handles and single-step undo passed')
  // Intercept before testing the guard: a regression must not open a real file dialog.
  const probe = await page.evaluate(async () => {
    const originalFetch = window.fetch.bind(window)
    const ipc = (command) => window.__TAURI_INTERNALS__.convertFileSrc(command, 'ipc')
    window.pngOutputs = []
    window.fetch = async (url, options) => {
      if (url !== ipc('save_png') && url !== ipc('sized_png_smoke_probe'))
        return originalFetch(url, options)
      if (url === ipc('save_png')) {
        const image = await createImageBitmap(new Blob([options.body], { type: 'image/png' }))
        try {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 1
          const ctx = canvas.getContext('2d')
          const sample = (dx) => {
            ctx.clearRect(0, 0, 1, 1)
            ctx.drawImage(image, image.width / 2 + dx, image.height / 2, 1, 1, 0, 0, 1, 1)
            return Array.from(ctx.getImageData(0, 0, 1, 1).data)
          }
          window.pngOutputs.push({ size: [image.width, image.height], pixels: [sample(0), sample(80)] })
        } finally {
          image.close()
        }
      }
      return new Response('true', {
        headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' },
      })
    }
    return window.__TAURI_INTERNALS__.invoke('sized_png_smoke_probe', new Uint8Array([1]))
  })
  expect(probe).toBe(true)
  const outputs = () => page.evaluate(() => window.pngOutputs)
  const checkOutput = async (pixels) => {
    const before = await outputs()
    await page.keyboard.press('Control+e')
    await expect.poll(outputs).toEqual([...before, { size: [3840, 2160], pixels }])
    await expect(page.locator('.operation')).toHaveCount(0)
  }
  const solid = [17, 17, 17, 255]
  const originalPixel = [128, 64, 32, 255]
  await page.keyboard.press('r')
  await page.mouse.move(left, top)
  await page.mouse.down()
  await page.mouse.move(left + 64, top + 64, { steps: 4 })
  await page.mouse.up()
  const redaction = page.locator('[data-redaction]')
  await expect(redaction).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect.poll(measure).toEqual([17, 17, 17, 255])
  const sourceFold = page.locator('[data-layer] button[aria-expanded]')
  await sourceFold.click()
  await expect(redaction).toHaveCount(0)
  await expect.poll(measure).toEqual([17, 17, 17, 255])
  await page.mouse.move(left + 32, top + 32)
  await page.mouse.down()
  await page.mouse.move(left + 112, top + 32, { steps: 4 })
  await page.mouse.up()
  await expect(redaction).toHaveAttribute('data-active', 'true')
  await expect(sourceFold).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(measure).toEqual([128, 64, 32, 255])
  await checkOutput([originalPixel, solid])
  await page.keyboard.press('Control+z')
  await expect.poll(measure).toEqual([17, 17, 17, 255])
  await checkOutput([solid, originalPixel])
  await redaction.getByRole('button', { name: '隐藏打码层' }).click()
  await page.keyboard.press('Control+e')
  await expect(page.locator('.notice')).toContainText('隐藏的打码层')
  await expect(page.locator('.operation')).toHaveCount(0)
  expect(await outputs()).toHaveLength(2)
  await page.keyboard.press('Control+z')
  await checkOutput([solid, originalPixel])
  await page.keyboard.press('Control+z')
  await expect(redaction).toHaveCount(0)
  await expect.poll(measure).toEqual([128, 64, 32, 255])
  await checkOutput([originalPixel, originalPixel])
  console.log('Native redaction draw, move, hidden export guard and undo with 4K PNG pixels passed')
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 100
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#207060'
    ctx.fillRect(0, 0, 100, 100)
    const data = new DataTransfer()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve))
    data.items.add(new File([blob], 'second.png', { type: 'image/png' }))
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await page.getByRole('button', { name: '自动拼图', exact: true }).click()
  await page.getByRole('button', { name: '横向等高', exact: true }).click()
  for (const [name, value] of [
    ['拼图尺寸', '64'],
    ['拼图间距', '10'],
    ['拼图留白', '5'],
  ]) {
    const field = page.getByLabel(name, { exact: true })
    await field.fill(value)
    await field.press('Enter')
  }
  await page.getByRole('button', { name: '应用拼图', exact: true }).click()
  await page.getByRole('button', { name: '画布属性', exact: true }).click()
  await expect(page.getByLabel('画布宽度')).toHaveValue('180')
  await expect(page.getByLabel('画布高度')).toHaveValue('74')
  await page.keyboard.press('Control+z')
  await page.getByRole('button', { name: '画布属性', exact: true }).click()
  await expect(page.getByLabel('画布宽度')).toHaveValue('3840')
  await expect(page.getByLabel('画布高度')).toHaveValue('2160')
  console.log('Native collage fit and single-step undo passed')
  await page.getByRole('button', { name: '文件', exact: true }).click()
  await page.getByRole('menuitem', { name: '图片导出设置', exact: true }).click()
  await page.getByRole('button', { name: '0.5×', exact: true }).click()
  await page.getByRole('button', { name: '确认导出', exact: true }).click()
  await expect.poll(async () => (await outputs()).at(-1)?.size).toEqual([1920, 1080])
  await expect(page.getByLabel('画布宽度')).toHaveValue('3840')
  await expect(page.getByLabel('画布高度')).toHaveValue('2160')
  console.log('Native sized PNG delivered expected dimensions without changing the board')
  await expect(page.locator('.operation')).toHaveCount(0)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const canvas = page.locator('canvas.upper-canvas')
  const layers = page.locator('[data-layer]')
  const content = page.getByLabel('文字内容')
  await button('收起右侧面板').click()
  await button('添加文字 (T)').click()
  await page.keyboard.press('t')
  await expect(page.locator('.ps-status-info')).toContainText('2 个图层')
  await expect(button('展开右侧面板')).toBeVisible()
  await canvas.click()
  await expect(content).toBeFocused()
  await page.keyboard.insertText('落点测试')
  await expect(content).toHaveValue('落点测试')
  await content.evaluate((node) => node.setSelectionRange(2, 4))
  // Each Chinese character occupies three UTF-8 bytes. Insert through WebView2 without the clipboard.
  await page.keyboard.insertText('字'.repeat(Math.ceil((4 * 1024 * 1024) / 3)))
  await expect(page.locator('.notice')).toContainText('4 MiB')
  await expect(content).toBeFocused()
  await expect(content).toHaveValue('落点测试')
  await page.keyboard.insertText('替换')
  await expect(content).toHaveValue('落点替换')
  console.log('Native oversized text refused with the original selection intact')
  await button('撤销 (Ctrl+Z)').click()
  await expect(content).toHaveValue('输入文字')
  await button('撤销 (Ctrl+Z)').click()
  await expect(layers).toHaveCount(2)
  console.log('Native text placement, auto-focus and separate input/creation undo passed')
  await button('绘制标注 (A)').click()
  const choices = page.getByRole('group', { name: '绘制类型' })
  await expect(choices.getByRole('button')).toHaveCount(7)
  await button('自由画笔').click()
  await canvas.click()
  await button('序号标记').click()
  await canvas.click()
  await expect(layers).toHaveCount(4)
  await page.keyboard.press('v')
  await expect(choices).toHaveCount(0)
  console.log('Native drawing panel switched between pen and marker')
  const active = page.locator('[data-layer][data-active=true]')
  const marker = layers.getByText('序号 1', { exact: true })
  await expect(layers.first()).toContainText('序号 1')
  await expect(layers.nth(1)).toContainText('自由画笔 1')
  const markerId = await layers.first().getAttribute('data-layer')
  const penId = await layers.nth(1).getAttribute('data-layer')
  const expectSelection = async (count, id) => {
    await expect(layers).toHaveCount(count)
    await expect(active).toHaveCount(1)
    await expect(active).toHaveAttribute('data-layer', id)
  }
  const layerIds = () => layers.evaluateAll((rows) => rows.map((row) => row.dataset.layer))
  const layerMenu = page.getByRole('menu', { name: '图层操作', exact: true })
  const command = (name) => layerMenu.getByRole('menuitem', { name })
  const openLayerMenu = async (target, position) => {
    await target.click({ button: 'right', position })
    await expect(layerMenu).toBeVisible()
  }
  const chooseCommand = async (name) => {
    await expect(command(name)).toBeEnabled()
    await command(name).click()
    await expect(layerMenu).toBeHidden()
  }
  const menuState = () =>
    layerMenu.getByRole('menuitem').evaluateAll((items) =>
      items.map((item) => [item.textContent, item.matches(':disabled, [aria-disabled="true"]')]),
    )
  await marker.click()
  await expectSelection(4, markerId)
  const markerOrder = await layerIds()
  await openLayerMenu(marker)
  await expect(command(/^置顶/)).toBeDisabled()
  const listCommands = await menuState()
  await page.keyboard.press('Escape')
  await expect(layerMenu).toBeHidden()
  await expectSelection(4, markerId)
  await openLayerMenu(canvas)
  expect(await menuState()).toEqual(listCommands)
  await chooseCommand(/^置底/)
  await expect.poll(layerIds).toEqual([...markerOrder.slice(1), markerId])
  await expectSelection(4, markerId)
  await openLayerMenu(marker)
  await expect(command(/^置底/)).toBeDisabled()
  await chooseCommand(/^置顶/)
  await expect.poll(layerIds).toEqual(markerOrder)
  await expectSelection(4, markerId)
  console.log('WebView2 canvas and list menus matched; marker moved to bottom and back to top')
  await button('删除图层 (Delete)').click()
  await expectSelection(3, penId)
  await expect(marker).toHaveCount(0)
  await button('撤销 (Ctrl+Z)').click()
  await expectSelection(4, markerId)
  await button('重做 (Ctrl+Y)').click()
  await expectSelection(3, penId)
  await expect(marker).toHaveCount(0)
  console.log('Native marker deletion, pen selection and undo/redo passed')

  // Exercise the release WebView's event handlers without reading or writing the OS clipboard.
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  const members = layers.getByLabel('组合成员')
  await expect(members).toHaveCount(3)
  const originalIds = await layerIds()
  const groupFold = page.locator('[data-group] button[aria-expanded]')
  await groupFold.press('Space')
  await expect(groupFold).toHaveAttribute('aria-expanded', 'false')
  await expect(layers).toHaveCount(0)
  await expect(page.locator('.ps-group-name')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Enter')
  await expect(active).toHaveCount(3)
  expect(await layerIds()).toEqual(originalIds)
  console.log('WebView2 source disclosure, canvas reveal and keyboard group folding passed')
  const reference = await page.evaluate(() => {
    const data = new DataTransfer()
    const event = new ClipboardEvent('cut', {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(event)
    return event.defaultPrevented ? data.getData('text/plain') : ''
  })
  expect(reference).toMatch(/^Pixel Studio · /)
  await expect(layers).toHaveCount(0)
  await page.evaluate((token) => {
    const data = new DataTransfer()
    data.setData('text/plain', token)
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, reference)
  await expect(active).toHaveCount(3)
  await expect(members).toHaveCount(3)
  const pastedIds = await layerIds()
  expect(new Set([...originalIds, ...pastedIds]).size).toBe(6)
  await page.keyboard.press('Escape')
  await layers.last().locator('.ps-name').click()
  await expect(active).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(layers).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(active).toHaveCount(3)
  expect(await layerIds()).toEqual(originalIds)
  await page.keyboard.press('Control+y')
  await expect(layers).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(active).toHaveCount(3)
  expect(await layerIds()).toEqual(pastedIds)
  console.log('Native grouped synthetic cut, plain-text paste, reselection and undo/redo passed')

  // Only replace this test profile's draft after verifying the freshly pasted layer IDs.
  const draft = (replacement) =>
    page.evaluate(async (bytes) => {
      const record = await new Promise((resolve, reject) => {
        const opening = indexedDB.open('pixel-studio')
        opening.onerror = () => reject(opening.error)
        opening.onsuccess = () => {
          const db = opening.result
          const tx = db.transaction('drafts', bytes ? 'readwrite' : 'readonly')
          db.close()
          const store = tx.objectStore('drafts')
          if (bytes)
            store.put(
              {
                version: 1,
                name: '旧稿.pixproj',
                savedAt: Date.now(),
                blob: new Blob([Uint8Array.from(bytes)]),
              },
              'current',
            )
          const request = store.get('current')
          tx.onabort = () => reject(tx.error)
          tx.oncomplete = () => resolve(request.result)
        }
      })
      return {
        version: record.version,
        bytes: [...new Uint8Array(await record.blob.arrayBuffer())],
      }
    }, replacement)
  const readV2 = async () => {
    await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout: 15000 })
    const record = await draft()
    expect(record.version).toBe(2)
    const entries = decodeArchive(Uint8Array.from(record.bytes))
    const manifest = JSON.parse(new TextDecoder().decode(entries.get('project.json')))
    expect(manifest).toMatchObject({ formatVersion: 2, project: { version: 2 } })
    expect(manifest.project.layers.map((l) => l.id).reverse()).toEqual(pastedIds)
    return { entries, manifest }
  }
  const { entries, manifest } = await readV2()
  const legacy = { ...manifest, formatVersion: 1, project: { ...manifest.project, version: 1 } }
  entries.set('project.json', new TextEncoder().encode(JSON.stringify(legacy)))
  const original = await draft([...encodeArchive(entries)])
  page.once('dialog', (dialog) => dialog.accept())
  await page.reload()
  await button('恢复草稿').click()
  await expect(members).toHaveCount(3)
  await expect(button('撤销 (Ctrl+Z)')).toBeDisabled()
  expect(await layerIds()).toEqual(pastedIds)
  expect(await draft()).toEqual(original)
  await layers.last().locator('.ps-name').click()
  await expect(active).toHaveCount(3)
  await page.keyboard.press('ArrowRight')
  await expect(button('撤销 (Ctrl+Z)')).toBeEnabled()
  const edited = await readV2()
  expect(edited.manifest.project.layers).toEqual(
    manifest.project.layers.map((l) => ({ ...l, x: l.x + 1 })),
  )
  expect(edited.manifest.assets).toEqual(manifest.assets)
  console.log('WebView2 preserved the V1 draft on recovery and autosaved the moved group as V2')

  const { project } = edited.manifest
  const [source] = project.layers
  expect(source).toMatchObject({ width: 300, height: 200, opacity: 1 })
  // A saved badge can still describe the previous edit. Wait for the actual Worker output.
  const expectSavedLayers = (expected) =>
    expect
      .poll(async () => (await readV2()).manifest, { timeout: 15000 })
      .toEqual({ ...edited.manifest, project: { ...project, layers: expected } })
  const faded = project.layers.map((layer) => ({ ...layer, opacity: 0.6 }))
  const memberOnly = [faded[0], ...project.layers.slice(1)]

  // At 100% a point two thirds of the way from centre to the right edge clears
  // both the smaller image and the pen dot. Include the paste and nudge offsets.
  await page.keyboard.press('1')
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
  const viewport = await canvas.boundingBox()
  await openLayerMenu(canvas, {
    x: (viewport.width - project.width) / 2 + source.x + source.width / 3,
    y: (viewport.height - project.height) / 2 + source.y,
  })
  await chooseCommand(/^进入组内编辑/)
  await expectSelection(3, source.id)
  await expect(members).toHaveCount(3)
  await expect(button('返回整组')).toBeVisible()
  const opacity = page.getByLabel('不透明度', { exact: true })
  await expect(opacity).toHaveValue('100')
  await opacity.fill('60')
  await opacity.press('Enter')
  await expectSavedLayers(memberOnly)

  await openLayerMenu(active.locator('.ps-name'))
  await chooseCommand(/^复制样式/)
  const styleDialog = page.getByRole('dialog', { name: '复制样式', exact: true })
  const checked = styleDialog.getByRole('checkbox', { checked: true })
  const transparency = styleDialog.getByRole('checkbox', { name: '透明度', exact: true })
  await expect(checked).toHaveCount(7)
  await styleDialog.getByRole('button', { name: '清空', exact: true }).click()
  await expect(checked).toHaveCount(0)
  await transparency.click()
  await expect(transparency).toBeChecked()
  await expect(checked).toHaveCount(1)
  await styleDialog.getByRole('button', { name: '确认复制', exact: true }).click()
  await expect(styleDialog).toBeHidden()
  await button('返回整组').click()
  await expect(active).toHaveCount(3)
  await openLayerMenu(layers.first().locator('.ps-name'))
  await chooseCommand(/^粘贴样式/)
  await expect(active).toHaveCount(3)
  await expectSavedLayers(faded)
  await button('撤销 (Ctrl+Z)').click()
  await expect(active).toHaveCount(3)
  await expectSavedLayers(memberOnly)
  await button('撤销 (Ctrl+Z)').click()
  await expectSelection(3, source.id)
  await expect(opacity).toHaveValue('100')
  await expectSavedLayers(project.layers)
  console.log('WebView2 member edit, opacity-only group paste and separate undo steps passed')
} finally {
  app.kill()
  await browser?.close()
}
