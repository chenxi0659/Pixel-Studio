import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const red = [255, 0, 0, 255],
  green = [0, 255, 0, 255],
  blue = [0, 0, 255, 255],
  clear = [0, 0, 0, 0]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const active = (page: Page) => page.locator('[data-layer][data-active=true]')
function image(name: string, width: number, height: number, color: number[]) {
  const png = new PNG({ width, height })
  for (let i = 0; i < png.data.length; i += 4) png.data.set(color, i)
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(png) }
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await opening
  ).setFiles([
    image('wide.png', 160, 80, red),
    image('tall.png', 60, 120, green),
    image('square.png', 80, 80, blue),
  ])
  await expect(page.locator('[data-layer]')).toHaveCount(3)
  await expect(page.locator('.operation')).toHaveCount(0)
})

async function number(page: Page, name: string, value: number) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.blur()
  await expect(input).toHaveValue(String(value))
}

async function configure(page: Page, mode: string) {
  await button(page, '自动拼图').click()
  await button(page, mode).click()
  await expect(button(page, mode)).toHaveAttribute('aria-pressed', 'true')
  await number(page, '拼图尺寸', 80)
  await number(page, '拼图间距', 10)
  await number(page, '拼图留白', 5)
}
async function exported(page: Page, w: number, h: number) {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const { width, height, data } = PNG.sync.read(await readFile(await (await next).path()))
  expect([width, height]).toEqual([w, h])
  await expect(page.locator('.operation')).toHaveCount(0)
  return (x: number, y: number) => {
    const i = 4 * (width * y + x)
    return Array.from(data.subarray(i, i + 4))
  }
}

test('horizontal collage uses document order, exact margins and gaps, one undo and editable layers', async ({
  page,
}) => {
  // Select in reverse to distinguish stack order from selection order.
  await button(page, 'tall.png').click({ modifiers: ['Control'] })
  await button(page, 'wide.png').click({ modifiers: ['Control'] })
  await expect(active(page)).toHaveCount(3)
  await configure(page, '横向等高')
  await expect(field(page, '画布适应拼图')).toBeChecked()
  await button(page, '应用拼图').click()
  const at = await exported(page, 310, 90)
  for (let x = 0; x < 310; x++) {
    const expected =
      x >= 5 && x < 165 ? red : x >= 175 && x < 215 ? green : x >= 225 && x < 305 ? blue : clear
    expect(at(x, 45), 'x=' + x).toEqual(expected)
  }
  for (const y of [4, 85]) expect(at(195, y)).toEqual(clear)
  for (const y of [5, 84]) expect(at(195, y)).toEqual(green)
  await page.keyboard.press('Control+z')
  const original = await exported(page, 1920, 1080)
  expect(original(85, 45)).toEqual(clear)
  // The importer staggers successive images by 27 px on a 1920 × 1080 board.
  expect(original(960, 540)).toEqual(green)
  expect(original(1014, 594)).toEqual(blue)
  await page.keyboard.press('Control+y')
  await button(page, 'tall.png').click()
  await expect(active(page)).toHaveCount(1)
  await expect(field(page, '图片宽度')).toHaveValue('40')
  await expect(field(page, '位置 X')).toHaveValue('195')
  await number(page, '位置 X', 205)
  const edited = await exported(page, 310, 90)
  expect(edited(180, 45)).toEqual(clear)
  expect(edited(220, 45)).toEqual(green)
  expect(edited(164, 45)).toEqual(red)
  expect(edited(225, 45)).toEqual(blue)
})

for (const mode of ['网格', '九宫格']) {
  test(
    mode + ' preserves aspect ratios in square cells and leaves unused cells transparent',
    async ({ page }) => {
      await page.keyboard.press('Control+a')
      await configure(page, mode)
      await button(page, '应用拼图').click()
      const grid = mode === '网格'
      const side = grid ? 180 : 270
      const at = await exported(page, side, side)
      expect(at(45, 24)).toEqual(clear)
      expect(at(45, 25)).toEqual(red)
      expect(at(45, 64)).toEqual(red)
      expect(at(45, 65)).toEqual(clear)
      expect(at(114, 45)).toEqual(clear)
      expect(at(115, 45)).toEqual(green)
      expect(at(154, 45)).toEqual(green)
      expect(at(155, 45)).toEqual(clear)
      expect(at(90, 45)).toEqual(clear)
      expect(at(45, 135)).toEqual(grid ? blue : clear)
      if (!grid) expect(at(225, 45)).toEqual(blue)
      expect(at(side - 45, side - 45)).toEqual(clear)
    },
  )
}

test('partial vertical collage preserves the canvas and leaves unselected pictures untouched', async ({
  page,
}) => {
  await button(page, 'wide.png').click({ modifiers: ['Control'] })
  await configure(page, '纵向等宽')
  await expect(field(page, '画布适应拼图')).not.toBeChecked()
  await button(page, '应用拼图').click()
  const at = await exported(page, 1920, 1080)
  expect(at(45, 44)).toEqual(red)
  expect(at(45, 45)).toEqual(clear)
  expect(at(45, 54)).toEqual(clear)
  expect(at(45, 55)).toEqual(blue)
  expect(at(960, 540)).toEqual(green)
})

test('selection changes retain the open panel, custom size and explicit canvas preference', async ({
  page,
}) => {
  await button(page, 'wide.png').click({ modifiers: ['Control'] })
  await expect(active(page)).toHaveCount(2)
  await button(page, '自动拼图').click()
  await number(page, '拼图尺寸', 157)
  const fit = field(page, '画布适应拼图')
  await expect(fit).not.toBeChecked()
  for (const [count, checked] of [
    [3, true],
    [2, false],
    [3, false],
  ] as const) {
    await button(page, 'tall.png').click({ modifiers: ['Control'] })
    await expect(active(page)).toHaveCount(count)
    await expect(button(page, '自动拼图')).toHaveAttribute('aria-expanded', 'true')
    await expect(field(page, '拼图尺寸')).toHaveValue('157')
    await expect(fit).toBeChecked({ checked })
    if (checked) await fit.uncheck()
  }
})

test('locked and grouped pictures cannot enter collage mode', async ({ page }) => {
  const row = page.locator('[data-layer]').filter({ hasText: 'wide.png' })
  await row.getByLabel('锁定图层').click()
  await button(page, 'square.png').click()
  await button(page, 'wide.png').click({ modifiers: ['Control'] })
  await expect(active(page)).toHaveCount(2)
  await expect(page.getByText('选择包含锁定图层，请先解锁。')).toBeVisible()
  await expect(button(page, '自动拼图')).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await expect(active(page)).toHaveCount(2)
  await expect(button(page, '自动拼图')).toBeVisible()
  await page.keyboard.press('Control+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(2)
  await expect(button(page, '自动拼图')).toHaveCount(0)
})

test('unified borders and hard shadows reserve space before each gap', async ({ page }) => {
  await button(page, 'wide.png').click()
  await button(page, '装饰').click()
  await number(page, '圆角', 12)
  await number(page, '描边宽度', 3)
  await button(page, '阴影').click()
  await number(page, '阴影水平偏移', 12)
  await number(page, '阴影垂直偏移', 0)
  await number(page, '阴影模糊', 0)
  await number(page, '阴影不透明度', 100)
  await page.keyboard.press('Control+a')
  await configure(page, '横向等高')
  await field(page, '统一圆角、描边和阴影').check()
  await button(page, '应用拼图').click()
  const at = await exported(page, 346, 90)
  for (const [left, width] of [
    [5, 160],
    [187, 40],
    [249, 80],
  ]) {
    expect(at(left, 5)).toEqual(clear)
    expect(at(left + 1, 45)).toEqual([255, 255, 255, 255])
    expect(at(left + width + 11, 45)).toEqual([0, 0, 0, 255])
    expect(at(left + width + 12, 45)).toEqual(clear)
  }
})

test('invalid values leave the project untouched and the panel can recover', async ({ page }) => {
  await page.keyboard.press('Control+a')
  await configure(page, '横向等高')
  await field(page, '拼图间距').fill('-1')
  await button(page, '应用拼图').click()
  await expect(page.getByRole('alert')).toBeVisible()
  const initial = await exported(page, 1920, 1080)
  expect(initial(960, 540)).toEqual(green)
  expect(initial(1014, 594)).toEqual(blue)
  await field(page, '拼图间距').fill('10')
  await button(page, '应用拼图').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await exported(page, 310, 90)
})
