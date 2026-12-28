import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const clear = [0, 0, 0, 0]
const green = [0, 255, 0, 128]

async function number(page: Page, name: string, value: number) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.press('Enter')
  await expect(input).toHaveValue(String(value))
}

async function seed(page: Page) {
  await page.goto('/')
  await expect(page.locator('.operation')).toHaveCount(0)
  await number(page, '画布宽度', 320)
  await number(page, '画布高度', 160)
  const image = new PNG({ width: 128, height: 64 })
  // At half-size on the board these single-pixel stripes cannot survive a 1× intermediate.
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++)
      image.data.set(
        x >= 64 ? green : x % 2 ? [0, 0, 255, 255] : [255, 0, 0, 255],
        (y * 128 + x) * 4,
      )
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await opening
  ).setFiles({ name: 'stripes.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await number(page, '图片宽度', 64)
  await expect(field(page, '图片高度')).toHaveValue('32')
}

async function settings(page: Page) {
  await button(page, '文件').click()
  await page.getByRole('menuitem', { name: /PNG 导出设置/ }).click()
  await expect(page.getByRole('dialog', { name: 'PNG 导出设置' })).toBeVisible()
}

async function download(
  page: Page,
  width: number,
  height: number,
  trigger = () => button(page, '确认导出').click(),
) {
  const next = page.waitForEvent('download')
  await trigger()
  const file = await next
  expect(file.suggestedFilename()).toMatch(/\.png$/i)
  const image = PNG.sync.read(await readFile(await file.path()))
  expect([image.width, image.height]).toEqual([width, height])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.operation')).toHaveCount(0)
  const at = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return [...image.data.subarray(i, i + 4)]
  }
  return { at, data: image.data }
}

test('2× renders original pixels at different zooms and leaves both direct exports at 1×', async ({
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
  const direct = await download(page, 320, 160, () =>
    page.locator('header').getByText('导出 PNG').click(),
  )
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

test('preset downloads round odd dimensions and validation enforces both output budgets', async ({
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
    [8193, 1],
    [1, 8193],
    [8192, 4097],
    [0, 10],
    [100, 0],
    [1.5, 20],
  ]) {
    await width.fill(String(w))
    await height.fill(String(h))
    await expect(confirm).toBeDisabled()
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  }
  await width.fill('8192')
  await height.fill('4096')
  await expect(confirm).toBeEnabled()
  await button(page, '取消').click()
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
