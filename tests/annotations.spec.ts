import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const red = [255, 69, 58, 255]
const clear = [0, 0, 0, 0]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const layers = (page: Page) => page.locator('[data-layer]')
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
})

async function choose(page: Page, kind: string) {
  await page.keyboard.press('a')
  await button(page, kind).click()
}

async function drag(
  page: Page,
  x: number,
  y: number,
  endX: number,
  endY: number,
  mode?: 'cancel' | 'shift' | 'pan',
) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing canvas')
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2
  const mouse = { button: mode === 'pan' ? ('middle' as const) : ('left' as const) }
  if (mode === 'shift') await page.keyboard.down('Shift')
  await page.mouse.move(cx + x, cy + y)
  await page.mouse.down(mouse)
  await page.mouse.move(cx + endX, cy + endY, { steps: 8 })
  if (mode === 'cancel') await page.keyboard.press('Escape')
  await page.mouse.up(mouse)
  if (mode === 'shift') await page.keyboard.up('Shift')
}

async function pixels(page: Page) {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const png = PNG.sync.read(await readFile(await (await next).path()))
  await expect(page.locator('.operation')).toHaveCount(0)
  expect([png.width, png.height]).toEqual([1920, 1080])
  return (x: number, y: number) => {
    const i = ((540 + y) * png.width + 960 + x) * 4
    return Array.from(png.data.subarray(i, i + 4))
  }
}

async function number(page: Page, label: string, value: string) {
  await field(page, label).fill(value)
  await field(page, label).press('Enter')
  await expect(field(page, label)).toHaveValue(value)
}

test('four annotations export distinct silhouettes with a reverse arrow and a vertical line', async ({
  page,
}) => {
  await button(page, '绘制标注 (A)').click()
  await button(page, '箭头').click()
  await drag(page, -40, -80, -200, -80)
  await choose(page, '直线')
  await drag(page, 120, -145, 120, -25)
  await choose(page, '矩形')
  await drag(page, -30, 140, -210, 20)
  await choose(page, '椭圆')
  await drag(page, 30, 20, 210, 140)
  await expect(layers(page)).toHaveCount(4)
  const at = await pixels(page)
  expect(at(-120, -80)).toEqual(red)
  expect(at(-180, -74)).toEqual(red)
  expect(at(-60, -74)).toEqual(clear)
  expect(at(120, -80)).toEqual(red)
  expect(at(130, -80)).toEqual(clear)
  expect(at(-207, 23)).toEqual(red)
  expect(at(-120, 80)).toEqual(clear)
  expect(at(33, 23)).toEqual(clear)
  expect(at(120, 23)).toEqual(red)
  expect(at(120, 80)).toEqual(clear)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(3)
  expect((await pixels(page))(120, 23)).toEqual(clear)
  await page.keyboard.press('Control+y')
  await expect(layers(page)).toHaveCount(4)
  expect((await pixels(page))(120, 23)).toEqual(red)
})

test('line width, color and rotation remain editable and undo independently of a sibling', async ({
  page,
}) => {
  await choose(page, '直线')
  await drag(page, -180, 0, -60, 0)
  await choose(page, '直线')
  await drag(page, 60, 0, 180, 0)
  await field(page, '标注颜色').fill('#22ccff')
  await number(page, '线宽', '20')
  await number(page, '旋转角度', '90')
  const blue = [34, 204, 255, 255]
  const rotated = await pixels(page)
  expect(rotated(-120, 0)).toEqual(red)
  expect(rotated(-120, 7)).toEqual(clear)
  expect(rotated(127, 40)).toEqual(blue)
  expect(rotated(160, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  const horizontal = await pixels(page)
  expect(horizontal(160, 7)).toEqual(blue)
  expect(horizontal(127, 40)).toEqual(clear)
  await page.keyboard.press('Control+z')
  const thin = await pixels(page)
  expect(thin(160, 0)).toEqual(blue)
  expect(thin(160, 7)).toEqual(clear)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(160, 0)).toEqual(red)
})

test('Shift circle stays in project coordinates through panning, fill and view changes', async ({
  page,
}) => {
  await choose(page, '椭圆')
  await drag(page, 0, 0, 80, -40, 'pan')
  await drag(page, 20, -100, 140, -50, 'shift')
  await expect(layers(page)).toHaveCount(1)
  await expect(field(page, '标注宽度')).toHaveValue('120')
  await expect(field(page, '标注高度')).toHaveValue('120')
  await field(page, '启用填充').check()
  await field(page, '填充颜色').fill('#ffe100')
  await button(page, '实际像素 (1)').click()
  await page.keyboard.press('0')
  await expect(field(page, '缩放比例')).not.toHaveText('100%')
  const at = await pixels(page)
  expect(at(0, 0)).toEqual([255, 225, 0, 255])
  expect(at(0, 57)).toEqual(red)
  expect(at(57, 0)).toEqual(red)
  expect(at(50, 50)).toEqual(clear)
})

test('click and escape during drag leave no phantom annotation or undo entry', async ({ page }) => {
  await choose(page, '矩形')
  await drag(page, -90, -50, 90, 50)
  await choose(page, '箭头')
  await drag(page, 0, 0, 0, 0)
  await expect(layers(page)).toHaveCount(1)
  await choose(page, '直线')
  await drag(page, -120, 0, 120, 0, 'cancel')
  await expect(layers(page)).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(layers(page)).toHaveCount(1)
  const at = await pixels(page)
  expect(at(0, 0)).toEqual(clear)
  expect(at(0, -47)).toEqual(red)
})

test('drawing at 80% zoom maps to project pixels and the duplicate keeps independent style', async ({
  page,
}) => {
  await button(page, '缩小').click()
  await expect(field(page, '缩放比例')).toHaveText('80%')
  await choose(page, '矩形')
  await number(page, '线宽', '12')
  await drag(page, -96, -48, 96, 48)
  await expect(field(page, '标注宽度')).toHaveValue('240')
  await expect(field(page, '标注高度')).toHaveValue('120')
  await expect(button(page, '裁剪 (C)')).toBeDisabled()
  await expect(button(page, '打码 (R)')).toBeDisabled()
  await page.keyboard.press('c')
  await page.keyboard.press('r')
  await page.keyboard.press('Control+d')
  await expect(layers(page)).toHaveCount(2)
  await field(page, '标注颜色').fill('#00aa33')
  const at = await pixels(page)
  expect(at(0, -51)).toEqual(red)
  expect(at(0, -27)).toEqual([0, 170, 51, 255])
  expect(at(0, -42)).toEqual(clear)
  await page.keyboard.press('Delete')
  await expect(layers(page)).toHaveCount(1)
  expect((await pixels(page))(0, -27)).toEqual(clear)
})

test('arrow end handle changes length without moving its tail', async ({ page }) => {
  await choose(page, '箭头')
  await drag(page, -130, 0, 130, 0)
  await drag(page, 130, 0, 210, 0)
  await expect(field(page, '标注长度')).toHaveValue('340')
  const at = await pixels(page)
  expect(at(-129, 0)).toEqual(red)
  expect(at(-135, 0)).toEqual(clear)
  expect(at(188, 6)).toEqual(red)
  await page.keyboard.press('Control+z')
  await expect(field(page, '标注长度')).toHaveValue('260')
})
