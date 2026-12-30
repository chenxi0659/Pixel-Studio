import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const clear = [0, 0, 0, 0]

test.beforeEach(async ({ page }) => {
  // Horizontal bands expose the fill, composite it with half-red, or hide it.
  const image = new PNG({ width: 256, height: 128 })
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 256; x++)
      image.data.set([255, 0, 0, y < 64 ? 0 : y < 96 ? 128 : 255], 4 * (y * 256 + x))
  await page.goto('/')
  await enterEditor(page)
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await opening
  ).setFiles({ name: 'bands.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
})

async function set(page: Page, name: string, value: number | string) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.press('Enter')
}

async function exported(page: Page) {
  const download = page.waitForEvent('download')
  await exportBoard(page)
  const { width, height, data } = PNG.sync.read(await readFile(await (await download).path()))
  expect([width, height]).toEqual([1920, 1080])
  await expect(page.locator('.operation')).toHaveCount(0)
  return (x: number, y: number) => {
    const i = 4 * ((540 + y) * width + 960 + x)
    return Array.from(data.subarray(i, i + 4))
  }
}

function near(pixel: number[], expected: number[]) {
  for (let i = 0; i < 4; i++)
    expect(
      Math.abs(pixel[i] - expected[i]),
      `RGBA [${pixel}] vs [${expected}]`,
    ).toBeLessThanOrEqual(2)
}

test('frame padding extends out, stroke stays inside and opacity applies once to the group', async ({
  page,
}) => {
  await set(page, '不透明度', 50)
  await button(page, '装饰').click()
  await button(page, '纯色').click()
  await set(page, '背景颜色 HEX', '#0000FF')
  await set(page, '外边距', 16)
  await set(page, '描边宽度', 6)
  await set(page, '描边颜色 HEX', '#00FF00')
  await set(page, '圆角', 24)
  const at = await exported(page)
  near(at(0, -20), [0, 0, 255, 128])
  near(at(0, 16), [128, 0, 127, 128])
  near(at(0, 48), [255, 0, 0, 128])
  near(at(127, 36), [255, 0, 0, 128])
  near(at(128, 36), [0, 0, 255, 128])
  near(at(127, 48), [0, 0, 255, 128])
  near(at(137, 0), [0, 0, 255, 128])
  for (const x of [138, 143]) near(at(x, 0), [0, 255, 0, 128])
  expect(at(144, 0)).toEqual(clear)
  expect(at(142, 78)).toEqual(clear)
  await button(page, '重置装饰').click()
  const reset = await exported(page)
  expect(reset(140, 0)).toEqual(clear)
  expect(reset(0, -20)).toEqual(clear)
  near(reset(0, 16), [255, 0, 0, 64])
  await page.keyboard.press('Control+z')
  await expect(field(page, '外边距')).toHaveValue('16')
  await expect(field(page, '圆角')).toHaveValue('24')
  const restored = await exported(page)
  for (const x of [0, 137, 140]) expect(restored(x, 16)).toEqual(at(x, 16))
  await page.keyboard.press('Control+y')
  await expect(button(page, '重置装饰')).toBeDisabled()
})

test('gradient follows rotation and the cropped frame, picker matches exported pixels', async ({
  page,
}) => {
  await set(page, '旋转角度', 90)
  await button(page, '装饰').click()
  await button(page, '渐变').click()
  await set(page, '背景颜色 HEX', '#FF0000')
  await set(page, '渐变终色 HEX', '#0000FF')
  await set(page, '渐变角度', 0)
  await field(page, '渐变角度').blur()
  await page.keyboard.press('c')
  await button(page, '1:1').click()
  await button(page, '应用裁剪').click()
  const at = await exported(page)
  expect(at(24, 70)).toEqual(clear)
  near(at(24, -48), [222, 0, 33, 255])
  near(at(24, 48), [31, 0, 224, 255])
  expect(at(-48, 48)).toEqual([255, 0, 0, 255])
  const box = await page.locator('canvas.upper-canvas').boundingBox()
  if (!box) throw Error('No surface')
  await page.keyboard.press('i')
  for (const dy of [-48, 48]) {
    const preview = await page
      .locator('canvas.lower-canvas')
      .evaluate((canvas: HTMLCanvasElement, offset) => {
        const x = Math.floor(canvas.width / 2) + 24
        const y = Math.floor(canvas.height / 2) + offset
        return Array.from(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data)
      }, dy)
    near(preview, at(24, dy))
    await page.mouse.click(box.x + box.width / 2 + 24, box.y + box.height / 2 + dy)
    await expect(field(page, '已取颜色')).toHaveValue(
      '#' + Buffer.from(at(24, dy).slice(0, 3)).toString('hex').toUpperCase(),
    )
    await expect(field(page, '已取 Alpha')).toHaveText('255')
  }
})

test('shadow stays outside a transparent frame and its soft edge respects offset', async ({
  page,
}) => {
  await button(page, '装饰').click()
  await button(page, '阴影').click()
  await set(page, '阴影颜色 HEX', '#00FF00')
  await set(page, '阴影不透明度', 50)
  await set(page, '阴影水平偏移', 24)
  await set(page, '阴影垂直偏移', 0)
  await set(page, '阴影模糊', 0)
  const sharp = await exported(page)
  expect(sharp(100, -24)).toEqual(clear)
  near(sharp(140, -24), [0, 255, 0, 128])
  expect(sharp(152, -24)).toEqual(clear)
  expect(sharp(-140, -24)).toEqual(clear)
  await set(page, '阴影模糊', 8)
  const soft = await exported(page)
  expect(soft(100, -24)).toEqual(clear)
  expect(soft(153, -24)[3]).toBeGreaterThan(0)
  expect(soft(153, -24)[3]).toBeLessThan(soft(149, -24)[3])
  await button(page, '阴影').click()
  expect((await exported(page))(140, -24)).toEqual(clear)
})
