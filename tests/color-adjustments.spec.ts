import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true })
const source = [40, 80, 120, 255]
const neutral = [128, 128, 128, 255]

test.beforeEach(async ({ page }) => {
  const input = new PNG({ width: 256, height: 128 })
  for (let y = 0; y < input.height; y++)
    for (let x = 0; x < input.width; x++) {
      const pixel =
        x < 16 ? [0, 0, 0, 0] : x < 48 ? [40, 80, 120, 128] : x >= 192 ? neutral : source
      input.data.set(pixel, 4 * (y * input.width + x))
    }
  await page.goto('/')
  await enterEditor(page)
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await opening
  ).setFiles({ name: 'color-bars.png', mimeType: 'image/png', buffer: PNG.sync.write(input) })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
  await button(page, '调整').click()
})

async function adjust(page: Page, name: string, n: number) {
  const input = field(page, name)
  await input.fill(String(n))
  await input.press('Enter')
  await expect(input).toHaveValue(String(n))
}
async function exported(page: Page) {
  const download = page.waitForEvent('download')
  await exportBoard(page)
  const { width, height, data } = PNG.sync.read(await readFile(await (await download).path()))
  expect([width, height]).toEqual([1920, 1080])
  await expect(page.locator('.operation')).toHaveCount(0)
  return (x = 0, y = 0) => {
    const start = 4 * ((540 + y) * width + 960 + x)
    return Array.from(data.subarray(start, start + 4))
  }
}
function closeRGBA(pixel: number[], expected: number[]) {
  for (let i = 0; i < 3; i++) expect(Math.abs(pixel[i] - expected[i])).toBeLessThanOrEqual(2)
  expect(pixel[3]).toBe(expected[3])
}
async function center(page: Page) {
  const box = await page.locator('canvas.upper-canvas').boundingBox()
  if (!box) throw Error('No surface')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('exposure is measured in hundredths of a stop, preserves source alpha and precedes contrast', async ({
  page,
}) => {
  await adjust(page, '曝光', 100)
  const plus = await exported(page)
  closeRGBA(plus(), [80, 160, 240, 255])
  closeRGBA(plus(-100), [80, 160, 240, 128])
  expect(plus(-120)).toEqual([0, 0, 0, 0])
  await adjust(page, '对比度', -50)
  closeRGBA((await exported(page))(), [104, 144, 184, 255])
  await adjust(page, '对比度', 0)
  await adjust(page, '曝光', -200)
  closeRGBA((await exported(page))(), [10, 20, 30, 255])
  await adjust(page, '曝光', 200)
  closeRGBA((await exported(page))(), [160, 255, 255, 255])
  await button(page, '重置调整').click()
  expect((await exported(page))()).toEqual(source)
})

test('warm and cool affect opposite channels, monochrome preserves the preceding color edits', async ({
  page,
}) => {
  await adjust(page, '色温', 100)
  const warm = await exported(page)
  expect(warm(84)[0]).toBeGreaterThan(warm(84)[2])
  expect(warm(84)[2]).toBeLessThan(neutral[2])
  expect(warm(-100)[3]).toBe(128)
  expect(warm(-120)).toEqual([0, 0, 0, 0])
  expect(warm(127, 63)).toEqual(warm(84))
  await adjust(page, '色温', -100)
  const cool = await exported(page)
  expect(cool(84)[0]).toBeLessThan(cool(84)[2])
  expect(cool(84)[0]).toBeLessThan(neutral[0])
  const bw = button(page, '黑白')
  await bw.click()
  await expect(bw).toHaveAttribute('aria-pressed', 'true')
  const grey = await exported(page)
  for (const x of [-100, 0, 84]) {
    const [r, g, b, a] = grey(x)
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1)
    expect(a).toBe(cool(x)[3])
  }
  await page.keyboard.press('Control+z')
  await expect(bw).toHaveAttribute('aria-pressed', 'false')
  expect((await exported(page))()).toEqual(cool())
  await page.keyboard.press('Control+y')
  expect((await exported(page))()).toEqual(grey())
  await bw.click()
  expect((await exported(page))()).toEqual(cool())
  await page.keyboard.press('Control+z')
  await button(page, '重置调整').click()
  await expect(bw).toHaveAttribute('aria-pressed', 'false')
  await expect(field(page, '色温')).toHaveValue('0')
  expect((await exported(page))()).toEqual(source)
  await page.keyboard.press('Control+z')
  expect((await exported(page))()).toEqual(grey())
})

test('exposure, warmth and monochrome leave redaction opaque and match the picker', async ({
  page,
}) => {
  const { x, y } = await center(page)
  await page.keyboard.press('r')
  await expect(button(page, '纯色遮挡')).toBeVisible()
  await page.mouse.move(x - 32, y - 20)
  await page.mouse.down()
  await page.mouse.move(x + 32, y + 20, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await button(page, '调整').click()
  await adjust(page, '曝光', 100)
  await adjust(page, '色温', 75)
  await button(page, '黑白').click()
  const at = await exported(page)
  expect(at()).toEqual([17, 17, 17, 255])
  expect(at(54)[0]).toBeGreaterThan(80)
  expect(at(-100)[3]).toBe(128)
  await page.keyboard.press('i')
  for (const dx of [0, 54, -100, -120]) {
    await page.mouse.click(x + dx, y)
    await expect(field(page, '已取颜色')).toHaveValue(
      '#' + Buffer.from(at(dx).slice(0, 3)).toString('hex').toUpperCase(),
    )
    await expect(field(page, '已取 Alpha')).toHaveText(String(at(dx)[3]))
  }
})

test('monochrome on its own can be reset, invalid inputs never replace an edit', async ({
  page,
}) => {
  for (const [label, limit] of [
    ['曝光', 200],
    ['色温', 100],
  ] as const) {
    const input = field(page, label)
    for (const value of [-limit - 1, limit + 1, 0.5]) {
      await input.fill(String(value))
      await input.press('Enter')
      await expect(input).toHaveValue('0')
    }
  }
  const reset = button(page, '重置调整')
  await expect(reset).toBeDisabled()
  const bw = button(page, '黑白')
  await bw.click()
  await expect(reset).toBeEnabled()
  await reset.click()
  await expect(bw).toHaveAttribute('aria-pressed', 'false')
  await expect(reset).toBeDisabled()
  await page.keyboard.press('Control+z')
  await expect(bw).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+z')
  await expect(bw).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('[data-layer]')).toHaveCount(1)
})
