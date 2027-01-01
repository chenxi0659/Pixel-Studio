import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { button, clear, download, field, green, number, seed, settings } from './png-helpers'

test('2× renders original pixels at different zooms and leaves the next PNG and Ctrl+E at 1×', async ({
  page,
}) => {
  await seed(page)
  await button(page, '实际像素 (1)').click()
  const zoom = field(page, '缩放比例')
  await expect(zoom).toHaveText('100%')
  await settings(page)
  await button(page, '2×').click()
  const first = await download(page, 640, 320)
  for (let x = 0; x < 64; x++)
    expect(first.at(256 + x, 160)).toEqual(x % 2 ? [0, 0, 255, 255] : [255, 0, 0, 255])
  expect(first.at(383, 191)).toEqual(green)
  expect(first.at(384, 191)).toEqual(clear)
  expect(first.at(383, 192)).toEqual(clear)
  await page.locator('canvas.upper-canvas').hover()
  await page.mouse.wheel(0, -400)
  await expect(zoom).not.toHaveText('100%')
  await settings(page)
  await button(page, '2×').click()
  expect((await download(page, 640, 320)).data.equals(first.data)).toBe(true)
  await settings(page)
  const direct = await download(page, 320, 160)
  const shortcut = await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  expect(shortcut.data.equals(direct.data)).toBe(true)
  await page.keyboard.press('Control+z')
  await expect(field(page, '图片宽度')).toHaveValue('128')
})

test('custom dimensions respect the lock, then scale each axis independently', async ({ page }) => {
  await seed(page)
  await settings(page)
  const lock = field(page, '保持比例')
  await expect(lock).toBeChecked()
  await field(page, '导出宽度').fill('641')
  await expect(field(page, '导出高度')).toHaveValue('321')
  await field(page, '导出高度').fill('480')
  await expect(field(page, '导出宽度')).toHaveValue('960')
  await lock.uncheck()
  await field(page, '导出高度').fill('320')
  await expect(field(page, '导出宽度')).toHaveValue('960')
  const { at } = await download(page, 960, 320)
  // The 64 × 32 board rectangle now occupies 192 × 64 pixels, centred.
  expect(at(383, 160)).toEqual(clear)
  expect(at(384, 160)[3]).toBe(255)
  expect(at(575, 160)).toEqual(green)
  expect(at(576, 160)).toEqual(clear)
  expect(at(540, 127)).toEqual(clear)
  expect(at(540, 128)).toEqual(green)
  expect(at(540, 191)).toEqual(green)
  expect(at(540, 192)).toEqual(clear)
  await expect(field(page, '图片宽度')).toHaveValue('64')
})

test('resolution presets keep exact dimensions and offer aspect fitting without resizing the board', async ({
  page,
}) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await seed(page)
  await settings(page)
  await button(page, '选中对象').click()
  for (const [preset, width, height] of [
    ['1080P', 1920, 1080],
    ['1440P', 2560, 1440],
    ['4K', 3840, 2160],
    ['8K', 7680, 4320],
  ] as const) {
    await button(page, preset).click()
    await expect(field(page, '导出宽度')).toHaveValue(String(width))
    await expect(field(page, '导出高度')).toHaveValue(String(height))
    await expect(button(page, '透明留边')).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, '确认导出')).toBeEnabled()
  }
  await button(page, '1080P').click()
  await field(page, '保持比例').check()
  await expect(field(page, '导出高度')).toHaveValue('960')
  await button(page, '指定区域').click()
  await field(page, '区域宽度').fill('160')
  await expect(field(page, '导出高度')).toHaveValue('1920')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(field(page, '图片宽度')).toHaveValue('64')
  await download(page, 320, 160, () => page.keyboard.press('Control+e'))
})

test('preset downloads round odd dimensions and large custom dimensions are accepted', async ({
  page,
}) => {
  await seed(page)
  await page.keyboard.press('Escape')
  await number(page, '画布宽度', 321)
  await number(page, '画布高度', 161)
  for (const scale of [0.5, 1, 4]) {
    await settings(page)
    const preset = button(page, scale + '×')
    await preset.click()
    await expect(preset).toHaveAttribute('aria-pressed', 'true')
    await download(page, Math.round(321 * scale), Math.round(161 * scale))
  }
  await settings(page)
  await field(page, '保持比例').uncheck()
  const width = field(page, '导出宽度'),
    height = field(page, '导出高度')
  const confirm = button(page, '确认导出')
  for (const [w, h] of [
    [Number.MAX_SAFE_INTEGER + 1, 1],
    [0, 10],
    [100, 0],
    [1.5, 20],
  ]) {
    await width.fill(String(w))
    await height.fill(String(h))
    await expect(confirm).toBeDisabled()
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  }
  await width.fill('9000')
  await height.fill('4097')
  await expect(confirm).toBeEnabled()
  await height.fill('16')
  await download(page, 9000, 16)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(field(page, '画布宽度')).toHaveValue('321')
})

test('rotating text does not swap shadow offsets when output scales 3× horizontally', async ({
  page,
}) => {
  await page.goto('/')
  const bytes = await page.evaluate(async () => {
    const renderer = '/tests/renderer.ts',
      textPath = '/src/text.ts'
    const { renderPng } = (await import(renderer)) as typeof import('./renderer')
    const { createTextLayer } = (await import(textPath)) as typeof import('../src/text')
    const layer = createTextLayer(1, 128, 128)
    layer.rotation = 90
    layer.text = {
      ...layer.text,
      content: 'H',
      fontSize: 24,
      align: 'center',
      color: '#ff0000',
      shadow: '#0000ff',
      shadowBlur: 0,
      shadowX: 48,
      shadowY: 24,
    }
    const png = await renderPng(
      { version: 1, width: 256, height: 256, layers: [layer] },
      { width: 768, height: 256 },
    )
    return Array.from(new Uint8Array(await png.arrayBuffer()))
  })
  const { data, width } = PNG.sync.read(Buffer.from(bytes))
  function origin(channel: number) {
    let left = Infinity,
      top = Infinity
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128 || data[i + channel] < 240) continue
      left = Math.min(left, (i / 4) % width)
      top = Math.min(top, Math.floor(i / 4 / width))
    }
    expect(Number.isFinite(left)).toBe(true)
    return { left, top }
  }
  const text = origin(0),
    shadow = origin(2)
  expect([shadow.left - text.left, shadow.top - text.top]).toEqual([144, 24])
})

test('分块 PNG 跨行跨列保留透明边界和原图色值', async ({ page }) => {
  await seed(page)
  await settings(page)
  await field(page, '保持比例').uncheck()
  await field(page, '导出宽度').fill('22000')
  await field(page, '导出高度').fill('320')
  const { at } = await download(page, 22000, 320)
  expect(at(8799, 160)).toEqual(clear)
  for (const x of [12287, 12288]) {
    expect(at(x, 127)).toEqual(clear)
    for (const y of [128, 140, 141, 191]) expect(at(x, y)).toEqual(green)
    expect(at(x, 192)).toEqual(clear)
  }
})

test('超出旧面积限制的 PNG 分块合成无需整幅输出画布', async ({ page }) => {
  await seed(page)
  const info = await page.evaluate(async () => {
    const module = '/tests/renderer.ts'
    const { renderImage, useEditor } = (await import(module)) as typeof import('./renderer')
    const original = HTMLCanvasElement.prototype.getContext
    let area = 0
    HTMLCanvasElement.prototype.getContext = new Proxy(original, {
      apply(target, canvas, args) {
        area = Math.max(area, canvas.width * canvas.height)
        return Reflect.apply(target, canvas, args)
      },
    })
    try {
      const file = await renderImage(useEditor.getState().project, { width: 9000, height: 5600 })
      const view = new DataView(await file.slice(0, 24).arrayBuffer())
      return [file.type, view.getUint32(16), view.getUint32(20), area]
    } finally {
      HTMLCanvasElement.prototype.getContext = original
    }
  })
  expect(info.slice(0, 3)).toEqual(['image/png', 9000, 5600])
  expect(info[3]).toBeLessThanOrEqual(4096 * 512)
})

test('超大 PNG 可在分块合成时取消，保留设置并可重新导出', async ({ page }) => {
  await seed(page)
  await settings(page)
  await field(page, '导出宽度').fill('50000')
  await button(page, '确认导出').click()
  await button(page, '取消任务').click({ timeout: 5000 })
  await expect(page.locator('.operation')).toHaveCount(0)
  await settings(page)
  await expect(field(page, '导出宽度')).toHaveValue('50000')
  await button(page, '1×').click()
  await download(page, 320, 160)
})

test('分块剔除保留心形顶部超出图片矩形的曲线', async ({ page }) => {
  await seed(page)
  const alpha = await page.evaluate(async () => {
    const renderer = '/tests/renderer.ts'
    const { renderPng, useEditor } = (await import(renderer)) as typeof import('./renderer')
    const project = useEditor.getState().project
    // The nominal top is 517. The left lobe extends into the strip above y=512.
    const blob = await renderPng({
      ...project,
      width: 500,
      height: 17000,
      layers: [
        {
          ...project.layers[0],
          x: 250,
          y: 5517,
          width: 300,
          height: 10000,
          mask: 'heart',
          innerZoom: 1.2,
        },
      ],
    })
    const sample = await createImageBitmap(blob, 169, 507, 1, 1)
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')!
    ctx.drawImage(sample, 0, 0)
    sample.close()
    return ctx.getImageData(0, 0, 1, 1).data[3]
  })
  expect(alpha).toBe(255)
})
