import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true })
const original = [64, 96, 160, 255]
const dark = [32, 48, 80, 255]
const clear = [0, 0, 0, 0]

test.beforeEach(async ({ page }) => {
  const image = new PNG({ width: 256, height: 128 })
  for (let i = 0; i < image.width * image.height; i++) {
    const x = i % image.width
    image.data.set(x < 16 ? clear : x < 32 ? [64, 96, 160, 128] : original, i * 4)
  }
  await page.goto('/')
  await enterEditor(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await chooser
  ).setFiles({ name: 'tones.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
  await button(page, '调整').click()
})

async function set(page: Page, name: string, value: number) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.press('Enter')
  await expect(input).toHaveValue(String(value))
}
async function pixels(page: Page) {
  const download = page.waitForEvent('download')
  await exportBoard(page)
  const { width, height, data } = PNG.sync.read(await readFile(await (await download).path()))
  expect([width, height]).toEqual([1920, 1080])
  await expect(page.locator('.operation')).toHaveCount(0)
  return (x = 0, y = 0) => {
    const at = ((y + 540) * 1920 + x + 960) * 4
    return Array.from(data.subarray(at, at + 4))
  }
}
function near(rgb: number[], expected: number[]) {
  for (let i = 0; i < 3; i++) expect(Math.abs(rgb[i] - expected[i])).toBeLessThanOrEqual(1)
  expect(rgb[3]).toBe(expected[3])
}
async function preview(page: Page) {
  return page
    .locator('canvas.lower-canvas')
    .evaluate((c: HTMLCanvasElement) =>
      Array.from(
        c.getContext('2d')!.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1)
          .data,
      ),
    )
}
async function center(page: Page) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing canvas')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('brightness, contrast and saturation are applied in order and reset as one edit', async ({
  page,
}) => {
  const before = await pixels(page)
  expect(before()).toEqual(original)
  await set(page, '亮度', -50)
  const reduced = await pixels(page)
  near(reduced(), dark)
  expect(reduced(-120)).toEqual(clear)
  near(reduced(-104), [32, 48, 80, 128])
  await set(page, '对比度', -50)
  near((await pixels(page))(), [80, 88, 104, 255])
  await set(page, '饱和度', -100)
  const grey = (await pixels(page))()
  near(grey, [87, 87, 87, 255])
  await button(page, '重置调整').click()
  const reset = await pixels(page)
  for (const x of [-120, -104, 0, 95]) expect(reset(x)).toEqual(before(x))
  await page.keyboard.press('Control+z')
  expect((await pixels(page))()).toEqual(grey)
  await page.keyboard.press('Control+y')
  expect((await pixels(page))()).toEqual(original)
})

test('continuous slider updates the canvas, records one step and discards an escaped drag', async ({
  page,
}) => {
  const slider = field(page, '亮度滑块')
  await slider.scrollIntoViewIfNeeded()
  const box = await slider.boundingBox()
  if (!box) throw Error('Missing slider')
  const y = box.y + box.height / 2
  async function drag() {
    await page.mouse.move(box!.x + box!.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(box!.x + box!.width * 0.18, y, { steps: 12 })
    await expect.poll(async () => (await preview(page))[2]).toBeLessThan(95)
  }
  await drag()
  await page.mouse.up()
  const adjusted = (await pixels(page))()
  expect(adjusted[2]).toBeLessThan(95)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))()).toEqual(original)
  await drag()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(() => preview(page)).toEqual(original)
  expect((await pixels(page))()).toEqual(original)
  await page.keyboard.press('Control+y')
  expect((await pixels(page))()).toEqual(adjusted)
})

test('solid redaction remains opaque and unchanged through processing, crop preview and picking', async ({
  page,
}) => {
  const { x, y } = await center(page)
  await page.keyboard.press('r')
  await expect(button(page, '纯色遮挡')).toBeVisible()
  await page.mouse.move(x - 30, y - 20)
  await page.mouse.down()
  await page.mouse.move(x + 30, y + 20, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await button(page, '调整').click()
  await set(page, '亮度', -50)
  const at = await pixels(page)
  expect(at()).toEqual([17, 17, 17, 255])
  near(at(60), dark)
  await page.keyboard.press('c')
  await expect(button(page, '应用裁剪')).toBeVisible()
  await expect.poll(() => preview(page)).toEqual([17, 17, 17, 255])
  await button(page, '1:1').click()
  await button(page, '应用裁剪').click()
  const crop = await pixels(page)
  expect(crop(80)).toEqual(clear)
  near(crop(45), dark)
  expect(crop()).toEqual([17, 17, 17, 255])
  await page.keyboard.press('i')
  await page.mouse.click(x + 45, y)
  await expect(field(page, '已取颜色')).toHaveValue(
    '#' + Buffer.from(crop(45).slice(0, 3)).toString('hex').toUpperCase(),
  )
  await page.mouse.click(x, y)
  await expect(field(page, '已取颜色')).toHaveValue('#111111')
})

test('two copies with the same image and redaction retain independent adjusted pixels', async ({
  page,
}) => {
  const { x, y } = await center(page)
  await page.keyboard.press('r')
  await page.mouse.move(x - 20, y - 20)
  await page.mouse.down()
  await page.mouse.move(x + 20, y + 20, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+d')
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await button(page, '变换').click()
  await set(page, '位置 X', 1250)
  await button(page, '调整').click()
  await set(page, '亮度', -50)
  const at = await pixels(page)
  expect(at(-60)).toEqual(original)
  near(at(350, 24), dark)
  expect(at(290, 24)).toEqual([17, 17, 17, 255])
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(350, 24)).toEqual(original)
})

test('keyboard slider and bounded numeric edits keep focus and avoid phantom undo steps', async ({
  page,
}) => {
  const slider = field(page, '对比度滑块')
  await slider.press('ArrowRight')
  await expect(field(page, '对比度')).toHaveValue('1')
  await slider.press('Escape')
  for (const bad of ['101', '-101', '1.5']) {
    const input = field(page, '对比度')
    await input.fill(bad)
    await input.press('Enter')
    await expect(input).toHaveValue('1')
  }
  await page.keyboard.press('Control+z')
  await expect(field(page, '对比度')).toHaveValue('0')
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(button(page, '重置调整')).toBeDisabled()
})

async function interruptBrightness(page: Page, reason: 'tab' | 'window') {
  const slider = field(page, '亮度滑块')
  await slider.scrollIntoViewIfNeeded()
  const box = await slider.boundingBox()
  if (!box) throw Error('Missing slider')
  const y = box.y + box.height / 2
  const move = (ratio: number) => page.mouse.move(box.x + box.width * ratio, y, { steps: 6 })
  await move(0.5)
  await page.mouse.down()
  await move(0.68)
  await expect(slider).toBeFocused()
  expect(Number(await slider.inputValue())).toBeGreaterThan(15)
  if (reason === 'tab') {
    await page.keyboard.press('Tab')
  } else
    await page.evaluate(() => {
      window.dispatchEvent(new Event('blur'))
    })
  await move(0.87)
  await move(0.74)
  await page.mouse.up()
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  return move
}

test('Tab during brightness drag does not split one gesture into multiple edits', async ({
  page,
}) => {
  await interruptBrightness(page, 'tab')
  expect(Number(await field(page, '亮度').inputValue())).toBeGreaterThan(0)
  await page.keyboard.press('Control+z')
  await expect(field(page, '亮度')).toHaveValue('0', { timeout: 1500 })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
})

test('window blur cancels the entire brightness drag and permits a fresh drag', async ({
  page,
}) => {
  const move = await interruptBrightness(page, 'window')
  await expect(field(page, '亮度')).toHaveValue('0', { timeout: 1500 })
  await expect.poll(() => preview(page)).toEqual(original)
  await move(0.5)
  await page.mouse.down()
  await move(0.22)
  await page.mouse.up()
  expect(Number(await field(page, '亮度').inputValue())).toBeLessThan(-30)
  await page.keyboard.press('Control+z')
  await expect(field(page, '亮度')).toHaveValue('0')
})
