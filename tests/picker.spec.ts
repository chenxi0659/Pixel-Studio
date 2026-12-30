import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true })
const layers = (p: Page) => p.locator('[data-layer]')
const red = [255, 69, 58, 255]
const clear = [0, 0, 0, 0]

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
})

async function gesture(page: Page, x: number, y: number, end?: [number, number], pan = false) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing Fabric canvas')
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2
  const mouse = { button: pan ? ('middle' as const) : ('left' as const) }
  await page.mouse.move(cx + x, cy + y)
  await page.mouse.down(mouse)
  if (end) await page.mouse.move(cx + end[0], cy + end[1], { steps: 6 })
  await page.mouse.up(mouse)
}

async function pixels(page: Page) {
  const download = page.waitForEvent('download')
  await exportBoard(page)
  const { data, width, height } = PNG.sync.read(await readFile(await (await download).path()))
  await expect(page.locator('.operation')).toHaveCount(0)
  expect([width, height]).toEqual([1920, 1080])
  return (x: number, y: number) => {
    const offset = ((height / 2 + y) * width + width / 2 + x) * 4
    return Array.from(data.subarray(offset, offset + 4))
  }
}

async function pick(page: Page, x: number, y: number, rgba: number[]) {
  await gesture(page, x, y)
  await expect(field(page, '已取颜色')).toHaveValue(
    '#' + Buffer.from(rgba.slice(0, 3)).toString('hex').toUpperCase(),
  )
  await expect(field(page, '已取 Alpha')).toHaveText(String(rgba[3]))
}

test('samples the exported composite, preserving partial alpha and ignoring checkerboard', async ({
  page,
}) => {
  await page.keyboard.press('j')
  await gesture(page, -140, 0, [140, 0])
  await gesture(page, 0, -100, [0, 100])
  const at = await pixels(page)
  expect(at(-80, 0)[3]).toBe(102)
  expect(at(0, 0)[3]).toBeCloseTo(163, 0)
  expect(at(90, 90)).toEqual(clear)
  await button(page, '取色器 (I)').click()
  await pick(page, -80, 0, at(-80, 0))
  await pick(page, 0, 0, at(0, 0))
  await pick(page, 90, 90, clear)
  await expect(button(page, '用于序号')).toBeDisabled()
  await expect(button(page, '用于标注')).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(1)
})

test('zoom and middle pan locate the underlying project pixel, not the scaled preview', async ({
  page,
}) => {
  await page.keyboard.press('b')
  await gesture(page, 100, -100)
  const at = await pixels(page)
  expect(at(100, -100)).toEqual(red)
  expect(at(105, -100)).toEqual(clear)
  await button(page, '缩小').click()
  await expect(field(page, '缩放比例')).toHaveText('80%')
  await page.keyboard.press('i')
  await gesture(page, 0, 0, [40, 40], true)
  await pick(page, 120, -40, at(100, -100))
  await pick(page, 124, -40, at(105, -100))
  await pick(page, 100, -100, clear)
})

test('selection handles never enter samples and Esc preserves the selected marker', async ({
  page,
}) => {
  await page.keyboard.press('n')
  await gesture(page, 0, 0)
  await page.keyboard.press('v')
  await layers(page).getByText('序号 1', { exact: true }).click()
  await page.keyboard.press('i')
  await pick(page, -32, -32, clear)
  await pick(page, 0, 24, red)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Delete')
  await expect(field(page, '已取颜色')).toHaveValue('#FF453A')
  await page.keyboard.press('Escape')
  await expect(field(page, '编号')).toHaveValue('1')
  await expect(field(page, '位置 X')).toHaveValue('960')
  await expect(field(page, '标记底色')).toHaveValue('#ff453a')
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(0)
})

test('applies sampled RGB to a selected rectangle fill and stroke in separate undo steps', async ({
  page,
}) => {
  await page.keyboard.press('n')
  await field(page, '标记底色').fill('#0077cc')
  await gesture(page, -120, 0)
  await page.keyboard.press('a')
  await button(page, '矩形').click()
  await gesture(page, 40, -60, [180, 60])
  const blue = [0, 119, 204, 255]
  await page.keyboard.press('i')
  await pick(page, -120, 24, blue)
  await button(page, '应用到填充').click()
  const filled = await pixels(page)
  expect(filled(110, 0)).toEqual(blue)
  expect(filled(42, 0)).toEqual(red)
  await page.keyboard.press('i')
  await pick(page, -120, 24, blue)
  await button(page, '应用到选中图层').click()
  expect((await pixels(page))(42, 0)).toEqual(blue)
  await page.keyboard.press('Control+z')
  const undo = await pixels(page)
  expect(undo(42, 0)).toEqual(red)
  expect(undo(110, 0)).toEqual(blue)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(110, 0)).toEqual(clear)
  await page.keyboard.press('Control+y')
  expect((await pixels(page))(110, 0)).toEqual(blue)
})

test('a sampled color becomes the next marker default without adding an undo record', async ({
  page,
}) => {
  await page.keyboard.press('b')
  await field(page, '标注颜色').fill('#217c49')
  await gesture(page, -120, 0)
  await field(page, '标注颜色').fill('#663399')
  await field(page, '标注颜色').blur()
  await page.keyboard.press('i')
  await pick(page, -120, 0, [33, 124, 73, 255])
  await button(page, '用于序号').click()
  const drawing = page.getByRole('group', { name: '绘制类型' })
  await expect(drawing.getByRole('button', { pressed: true })).toHaveAccessibleName('序号标记')
  await expect(field(page, '标记底色')).toHaveValue('#217c49')
  await gesture(page, 120, 0)
  expect((await pixels(page))(120, 24)).toEqual([33, 124, 73, 255])
  await page.keyboard.press('i')
  await pick(page, 120, 24, [33, 124, 73, 255])
  await button(page, '用于标注').click()
  await expect(drawing.getByRole('button', { pressed: true })).toHaveAccessibleName('自由画笔')
  await expect(field(page, '标注颜色')).toHaveValue('#217c49')
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(0)
})

test('hover previews do not replace the picked color and a drag samples on release', async ({
  page,
}) => {
  await page.keyboard.press('b')
  await gesture(page, -120, 0)
  await field(page, '标注颜色').fill('#217c49')
  await gesture(page, 120, 0)
  await page.keyboard.press('i')
  await pick(page, -120, 0, red)
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing Fabric canvas')
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x + 120, y)
  await expect(field(page, '实时颜色')).toHaveValue('#217C49')
  await expect(field(page, '已取颜色')).toHaveValue('#FF453A')
  await gesture(page, -120, 0, [120, 0])
  await expect(field(page, '已取颜色')).toHaveValue('#217C49')
  await page.mouse.move(x - 120, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 10, y)
  await page.mouse.up()
  await expect(field(page, '实时颜色')).toHaveValue('')
  await expect(field(page, '已取颜色')).toHaveValue('#217C49')
})
