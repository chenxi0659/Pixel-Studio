import { expect, test, type Page } from '@playwright/test'
import { button, clear, download, field, green, number, seed, settings } from './png-helpers'

const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]

async function area(page: Page, x: number, y: number, width: number, height: number) {
  await settings(page)
  await button(page, '指定区域').click()
  await field(page, '区域 X').fill(String(x))
  await field(page, '区域 Y').fill(String(y))
  await field(page, '区域宽度').fill(String(width))
  await field(page, '区域高度').fill(String(height))
}

async function position(page: Page, x: number, y: number) {
  await number(page, '位置 X', x)
  await number(page, '位置 Y', y)
}

test.use({ deviceScaleFactor: 1.5 })

test('an offset 2× region preserves original stripes and transparent edges across zooms', async ({
  page,
}) => {
  await seed(page)
  async function render() {
    await area(page, 143, 61, 53, 23)
    await button(page, '2×').click()
    await expect(page.getByRole('dialog')).toContainText('输出尺寸 106 × 46 px')
    return download(page, 106, 46)
  }
  await expect(field(page, '缩放比例')).toHaveText('100%')
  const first = await render()
  // The 64 × 32 frame starts at (128, 64). The region cuts through its left half.
  for (let x = 0; x < 34; x++) expect(first.at(x, 6)).toEqual(x % 2 ? blue : red)
  expect(first.at(34, 5)).toEqual(clear)
  expect(first.at(34, 6)).toEqual(green)
  expect(first.at(97, 45)).toEqual(green)
  expect(first.at(98, 45)).toEqual(clear)
  await button(page, '放大').click()
  await expect(field(page, '缩放比例')).not.toHaveText('100%')
  expect((await render()).data.equals(first.data)).toBe(true)
})

test('invalid region fields block export; the last board pixel is a valid 1 × 1 region', async ({
  page,
}) => {
  await seed(page)
  await position(page, 304, 152)
  await area(page, 319, 159, 1, 1)
  const confirm = button(page, '确认导出')
  const alert = page.getByRole('dialog').getByRole('alert')
  for (const [label, invalid, message] of [
    ['区域 X', '', /整数/],
    ['区域 Y', '-1', /整数/],
    ['区域 X', '0.5', /整数/],
    ['区域宽度', '0', /正整数/],
    ['区域高度', '0.5', /正整数/],
    ['区域宽度', '2', /超出画板范围/],
    ['区域高度', '2', /超出画板范围/],
  ] as const) {
    const input = field(page, label)
    const valid = await input.inputValue()
    await input.fill(invalid)
    await expect(alert).toHaveText(message)
    await expect(confirm).toBeDisabled()
    await input.fill(valid)
    await expect(confirm).toBeEnabled()
  }
  expect((await download(page, 1, 1)).at(0, 0)).toEqual(green)
})

test('selection clips each frame to the board and omits an intervening visible layer', async ({
  page,
}) => {
  await seed(page)
  await position(page, 8, 152)
  await button(page, '复制图层 (Ctrl+D)').click()
  await position(page, 50, 136)
  await button(page, '复制图层 (Ctrl+D)').click()
  await position(page, 84, 120)
  await number(page, '旋转角度', 90)
  await page
    .locator('[data-layer] .ps-name')
    .last()
    .click({ modifiers: ['Control'] })
  await settings(page)
  await button(page, '选中对象').click()
  // Bottom frame [0, 40) × [136, 160), rotated top frame [68, 100) × [88, 152).
  await expect(page.getByRole('dialog')).toContainText('2 个图层 · 画板内 100 × 72 px')
  await button(page, '2×').click()
  const { at } = await download(page, 200, 144)
  expect(at(0, 143)).toEqual(red)
  expect(at(15, 143)).toEqual(blue)
  expect(at(79, 95)).toEqual(clear)
  expect(at(79, 96)).toEqual(green)
  expect(at(180, 0)).toEqual(red)
  expect(at(180, 1)).toEqual(blue)
  expect(at(199, 127)).toEqual(green)
  expect(at(199, 128)).toEqual(clear)
  expect(at(108, 108)).toEqual(clear)
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
  const board = await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  expect(board.at(54, 142)).toEqual(green)
})

test('selection requires a visible intersection, including a locked one-pixel sliver', async ({
  page,
}) => {
  await seed(page)
  async function unavailable() {
    await settings(page)
    await expect(button(page, '选中对象')).toBeDisabled()
    await expect(button(page, '确认导出')).toBeEnabled()
    await button(page, '取消').click()
  }
  await button(page, '画布属性').click()
  await unavailable()
  await page.locator('[data-layer] .ps-name').click()
  await button(page, '隐藏图层').click()
  await unavailable()
  await button(page, '显示图层').click()
  await number(page, '不透明度', 0)
  await unavailable()
  await number(page, '不透明度', 100)
  await number(page, '位置 X', 352)
  await unavailable()
  await number(page, '位置 X', 351)
  await button(page, '锁定图层').click()
  await settings(page)
  await button(page, '选中对象').click()
  await button(page, '2×').click()
  const { at } = await download(page, 2, 64)
  expect(at(0, 0)).toEqual(red)
  expect(at(1, 63)).toEqual(blue)
})

test('transparent margins exclude adjacent pixels and cover crops from the region centre', async ({
  page,
}) => {
  await seed(page)
  async function square() {
    await area(page, 140, 72, 32, 16)
    await button(page, '1080P').click()
    await expect(button(page, '透明留边')).toHaveAttribute('aria-pressed', 'true')
    await field(page, '导出宽度').fill('32')
    await field(page, '导出高度').fill('32')
  }
  await square()
  const contain = await download(page, 32, 32)
  // Adjacent board rows have colour, so both margins must be explicitly clipped.
  expect(contain.at(29, 7)).toEqual(clear)
  expect(contain.at(29, 8)).toEqual(green)
  expect(contain.at(29, 23)).toEqual(green)
  expect(contain.at(29, 24)).toEqual(clear)
  await square()
  await button(page, '居中裁切').click()
  const cover = await download(page, 32, 32)
  // The central 16 board pixels start at x=148. Green begins 12 board pixels later.
  expect(cover.at(0, 0)).toEqual(red)
  expect(cover.at(23, 31)).toEqual(blue)
  expect(cover.at(24, 31)).toEqual(green)
  expect(cover.at(31, 0)).toEqual(green)
})

test('solid redaction and an ellipse mask survive both selection and region export', async ({
  page,
}) => {
  await seed(page)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
  await button(page, '打码 (R)').click()
  const box = await page.locator('canvas.upper-canvas').boundingBox()
  if (!box) throw new Error('Missing interactive canvas')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x - 12, y - 8)
  await page.mouse.down()
  await page.mouse.move(x + 8, y + 8, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await button(page, '形状蒙版').click()
  await button(page, '椭圆形').click()
  await settings(page)
  await button(page, '选中对象').click()
  await button(page, '2×').click()
  const selected = await download(page, 128, 64)
  expect(selected.at(2, 2)).toEqual(clear)
  expect(selected.at(125, 61)).toEqual(clear)
  expect(selected.at(21, 32)).toEqual(blue)
  expect(selected.at(100, 32)).toEqual(green)
  const interior = new Set<string>()
  for (let y = 20; y < 44; y++)
    for (let x = 44; x < 76; x++) interior.add(selected.at(x, y).join(','))
  expect([...interior]).toEqual(['17,17,17,255'])
  await area(page, 128, 64, 64, 32)
  await button(page, '2×').click()
  expect((await download(page, 128, 64)).data.equals(selected.data)).toBe(true)
})
