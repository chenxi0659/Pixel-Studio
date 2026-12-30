import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { button, clear, field, green, seed, settings } from './png-helpers'

const formats = ['JPEG', 'WebP'] as const
const white = [255, 255, 255, 255]
const greenOnWhite = [127, 255, 127, 255]

test('6A 顶栏和文件菜单按格式打开，最小窗口取消不写文件', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await seed(page)
  const files: string[] = []
  page.on('download', (file) => files.push(file.suggestedFilename()))
  for (const format of ['PNG', ...formats]) {
    const name = `导出 ${format}`
    const top = button(page, name)
    await expect(top).toBeInViewport({ ratio: 1 })
    await top.click()
    await expect(button(page, format)).toHaveAttribute('aria-pressed', 'true')
    await button(page, '取消').click()
    await button(page, '文件').click()
    await expect(page.getByRole('menuitem', { name: '图片导出设置' })).toHaveCount(0)
    await page.getByRole('menuitem', { name, exact: true }).click()
    await expect(button(page, format)).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(files).toEqual([])
  }
  expect(await page.locator('header').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

async function download(
  page: Page,
  format: (typeof formats)[number],
  width: number,
  height: number,
  points: [number, number][],
) {
  const next = page.waitForEvent('download')
  await button(page, '确认导出').click()
  const file = await next
  const bytes = await readFile(await file.path())
  if (format === 'JPEG') {
    expect(file.suggestedFilename()).toBe('Pixel Studio.jpg')
    expect(bytes.toString('hex', 0, 3)).toBe('ffd8ff')
  } else {
    expect(file.suggestedFilename()).toBe('Pixel Studio.webp')
    expect(bytes.toString('latin1', 0, 4)).toBe('RIFF')
    expect(bytes.toString('latin1', 8, 12)).toBe('WEBP')
  }
  const image = await page.evaluate(
    async ({ bytes, points }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
      const { width, height } = bitmap
      const ctx = new OffscreenCanvas(width, height).getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const pixels = points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
      return { width, height, pixels }
    },
    { bytes: [...bytes], points },
  )
  expect([image.width, image.height]).toEqual([width, height])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.operation')).toHaveCount(0)
  return image.pixels
}

// Lossy colour channels may vary slightly; alpha must survive exactly.
function expectPixel(actual: number[], expected: number[]) {
  expect(actual[3]).toBe(expected[3])
  for (let c = 0; c < 3; c++) expect(Math.abs(actual[c] - expected[c])).toBeLessThanOrEqual(6)
}

for (const format of formats) {
  test(`${format} validates quality from 1 to 100 without blocking PNG`, async ({ page }) => {
    await seed(page)
    await settings(page)
    const quality = field(page, '压缩质量')
    const confirm = button(page, '确认导出')
    await expect(button(page, 'PNG')).toHaveAttribute('aria-pressed', 'true')
    await expect(quality).toBeHidden()
    await button(page, format).click()
    await expect(quality).toHaveValue('90')
    for (const value of ['0', '101', '25.5']) {
      await quality.fill(value)
      await expect(confirm).toBeDisabled()
    }
    for (const value of ['1', '100']) {
      await quality.fill(value)
      await expect(confirm).toBeEnabled()
    }
    await quality.clear()
    await expect(confirm).toBeDisabled()
    await button(page, 'PNG').click()
    await expect(quality).toBeHidden()
    await expect(confirm).toBeEnabled()
  })

  test(`${format} passes quality to the encoder and fits an offset region`, async ({ page }) => {
    await seed(page)
    await settings(page, format)
    await field(page, '压缩质量').fill('83')
    await button(page, '指定区域').click()
    await field(page, '区域 X').fill('144')
    await field(page, '区域 Y').fill('68')
    await field(page, '区域宽度').fill('64')
    await field(page, '区域高度').fill('24')
    await field(page, '保持比例').uncheck()
    const jpeg = format === 'JPEG'
    await button(page, jpeg ? '白色留边' : '透明留边').click()
    await field(page, '导出宽度').fill('256')
    await field(page, '导出高度').fill('160')
    await expect(page.getByRole('dialog')).toContainText('输出尺寸 256 × 160 px')

    // Observe the real encoder arguments; file size is not a reliable quality metric.
    const calls = await page.evaluateHandle(() => {
      const calls: unknown[] = []
      const encode = HTMLCanvasElement.prototype.toBlob
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        HTMLCanvasElement.prototype.toBlob = encode
        calls.push([type, quality])
        encode.call(this, callback, type, quality)
      }
      return calls
    })
    // At 4×, rows 32..127 are content. Adjacent image rows must not enter either margin.
    const [top, bottom, empty, translucent] = await download(page, format, 256, 160, [
      [128, 24],
      [128, 136],
      [224, 80],
      [128, 80],
    ])
    expect(await calls.jsonValue()).toEqual([[jpeg ? 'image/jpeg' : 'image/webp', 0.83]])
    for (const pixel of [top, bottom, empty]) expectPixel(pixel, jpeg ? white : clear)
    expectPixel(translucent, jpeg ? greenOnWhite : green)
  })
}

test('JPEG and WebP keep selection redactions without inserting an undo step', async ({ page }) => {
  await seed(page)
  await button(page, '实际像素 (1)').click()
  await button(page, '打码 (R)').click()
  const box = await page.locator('canvas.upper-canvas').boundingBox()
  if (!box) throw new Error('Missing interactive canvas')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x - 12, y - 8)
  await page.mouse.down()
  await page.mouse.move(x + 12, y + 8, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  for (const format of formats) {
    await settings(page)
    await button(page, format).click()
    await button(page, '选中对象').click()
    await button(page, '4×').click()
    const [stripedSide, greenSide, outside] = await download(page, format, 256, 128, [
      [104, 64],
      [152, 64],
      [216, 64],
    ])
    expectPixel(stripedSide, [17, 17, 17, 255])
    expectPixel(greenSide, [17, 17, 17, 255])
    expectPixel(outside, format === 'JPEG' ? greenOnWhite : green)
    await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(1)
    await expect(field(page, '已打码')).toBeVisible()
  }
  await page.keyboard.press('Control+z')
  await expect(field(page, '已打码')).toHaveCount(0)
  await expect(field(page, '图片宽度')).toHaveValue('64')
  await page.keyboard.press('Control+y')
  await expect(field(page, '已打码')).toBeVisible()
})
