import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const layers = (page: Page) => page.locator('[data-layer]')
const input = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const red = [255, 69, 58, 255]
const clear = [0, 0, 0, 0]

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await button(page, '实际像素 (1)').click()
  await expect(input(page, '缩放比例')).toHaveText('100%')
})

async function stroke(page: Page, points: [number, number][], cancel = false) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing fabric canvas')
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x + points[0][0], y + points[0][1])
  await page.mouse.down()
  for (const [u, v] of points.slice(1)) await page.mouse.move(x + u, y + v, { steps: 8 })
  if (cancel) await page.keyboard.press('Escape')
  await page.mouse.up()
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

async function edit(page: Page, name: string, value: string) {
  const field = input(page, name)
  await field.fill(value)
  await field.press('Enter')
  await expect(field).toHaveValue(value)
}

test('pen click, cornered stroke and cancelled gesture have independent history', async ({
  page,
}) => {
  await page.keyboard.press('a')
  await button(page, '自由画笔').click()
  await stroke(page, [[-120, -60]])
  await stroke(page, [
    [-120, 60],
    [120, 60],
    [120, -60],
  ])
  await stroke(
    page,
    [
      [-100, 0],
      [100, 0],
    ],
    true,
  )
  await expect(layers(page)).toHaveCount(2)
  const at = await pixels(page)
  expect(at(-120, -60)).toEqual(red)
  expect(at(-115, -60)).toEqual(clear)
  expect(at(-20, 60)).toEqual(red)
  expect(at(120, 0)).toEqual(red)
  expect(at(0, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(1)
  const dot = await pixels(page)
  expect(dot(-120, -60)).toEqual(red)
  expect(dot(120, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(layers(page)).toHaveCount(1)
})

test('highlighter applies alpha once per path and composites separately drawn paths', async ({
  page,
}) => {
  await page.keyboard.press('j')
  await stroke(page, [
    [-100, -100],
    [100, 100],
    [-100, 100],
    [100, -100],
  ])
  await stroke(page, [
    [60, -120],
    [60, 120],
  ])
  await expect(layers(page)).toHaveCount(2)
  const at = await pixels(page)
  expect(at(0, 0)[3]).toBe(102)
  expect(at(-60, -60)[3]).toBe(102)
  expect(at(60, 60)[3]).toBeCloseTo(163, 0)
  expect(at(-60, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  const single = await pixels(page)
  expect(single(60, 60)[3]).toBe(102)
  expect(single(60, 0)).toEqual(clear)
})

test('pen edits at 80% preserve the centerline and transformed endpoints in PNG', async ({
  page,
}) => {
  await button(page, '缩小').click()
  await expect(input(page, '缩放比例')).toHaveText('80%')
  await page.keyboard.press('b')
  await stroke(page, [
    [-80, 0],
    [80, 0],
  ])
  await page.keyboard.press('v')
  await page.getByText('自由画笔 1', { exact: true }).click()
  await input(page, '标注颜色').fill('#22ccff')
  await edit(page, '线宽', '20')
  await edit(page, '旋转角度', '90')
  const blue = [34, 204, 255, 255]
  const rotated = await pixels(page)
  expect(rotated(7, 50)).toEqual(blue)
  expect(rotated(0, 107)).toEqual(blue)
  expect(rotated(0, 115)).toEqual(clear)
  expect(rotated(30, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(107, 0)).toEqual(blue)
})

test('highlighter dot remains editable independently of adjacent pen marks', async ({ page }) => {
  await page.keyboard.press('b')
  await stroke(page, [[-80, 0]])
  await button(page, '荧光笔').click()
  await stroke(page, [[80, 0]])
  await page.keyboard.press('Escape')
  await page.getByText('荧光笔 1', { exact: true }).click()
  await expect(input(page, '线宽')).toHaveValue('24')
  await expect(input(page, '不透明度')).toHaveValue('40')
  await edit(page, '不透明度', '100')
  const at = await pixels(page)
  expect(at(-80, 0)).toEqual(red)
  expect(at(88, 0)).toEqual([255, 218, 50, 255])
  expect(at(94, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(88, 0)[3]).toBe(102)
})

test('live pen preview disappears on cancellation without ever entering the document', async ({
  page,
}) => {
  await page.keyboard.press('b')
  const surface = page.locator('canvas.lower-canvas')
  const centerPixel = () =>
    surface.evaluate((node) => {
      const c = node as HTMLCanvasElement
      return Array.from(
        c.getContext('2d')!.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1)
          .data,
      )
    })
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing fabric canvas')
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x - 80, y)
  const background = await centerPixel()
  await page.mouse.down()
  await page.mouse.move(x + 80, y, { steps: 6 })
  await expect.poll(centerPixel).toEqual(red)
  await expect(layers(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(centerPixel).toEqual(background)
  await expect(layers(page)).toHaveCount(0)
  await stroke(page, [[0, 0]])
  await expect(layers(page)).toHaveCount(1)
})

test('shrinking a broad stroke below its diameter keeps the opposite edge fixed', async ({
  page,
}) => {
  await page.keyboard.press('j')
  await stroke(page, [
    [-80, 0],
    [80, 0],
  ])
  await page.keyboard.press('v')
  await page.getByText('荧光笔 1', { exact: true }).click()
  await stroke(page, [
    [92, 0],
    [-88, 0],
  ])
  const at = await pixels(page)
  expect(at(-98, 0)).toEqual(clear)
  expect(at(-90, 0)[3]).toBe(102)
  expect(at(-70, 0)[3]).toBe(102)
  expect(at(-65, 0)).toEqual(clear)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(70, 0)[3]).toBe(102)
})
