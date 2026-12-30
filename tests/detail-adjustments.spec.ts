import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { Layer } from '../src/model'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true })

async function openImage(page: Page, secret?: number) {
  const input = new PNG({ width: 256, height: 128 })
  for (let y = 0; y < input.height; y++)
    for (let x = 0; x < input.width; x++) {
      const hidden = secret !== undefined && x >= 96 && x < 160 && y >= 44 && y < 84
      const value = hidden ? secret : x < 128 ? 80 : 160
      const alpha = x < 16 ? 0 : x < 64 ? 128 : 255
      input.data.set([value, value, value, alpha], 4 * (y * input.width + x))
    }
  await page.goto('/')
  await enterEditor(page)
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await opening
  ).setFiles({ name: 'step.png', mimeType: 'image/png', buffer: PNG.sync.write(input) })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
  const box = await page.locator('canvas.upper-canvas').boundingBox()
  if (!box) throw Error('No surface')
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  if (secret !== undefined) {
    await page.keyboard.press('r')
    await expect(button(page, '纯色遮挡')).toBeVisible()
    await page.mouse.move(x - 32, y - 20)
    await page.mouse.down()
    await page.mouse.move(x + 32, y + 20, { steps: 6 })
    await page.mouse.up()
    await page.keyboard.press('Escape')
  }
  await button(page, '调整').click()
  return { x, y }
}

async function adjust(page: Page, name: string, value: number) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.press('Enter')
  await expect(input).toHaveValue(String(value))
}

async function exported(page: Page) {
  const download = page.waitForEvent('download')
  await exportBoard(page)
  const { width, height, data } = PNG.sync.read(await readFile(await (await download).path()))
  expect([width, height]).toEqual([1920, 1080])
  await expect(page.locator('.operation')).toHaveCount(0)
  return {
    data,
    at(x = 0, y = 0) {
      const start = 4 * ((540 + y) * width + 960 + x)
      return Array.from(data.subarray(start, start + 4))
    },
  }
}

test('sharpen increases contrast across a step, blur smooths it and reset is reversible', async ({
  page,
}) => {
  await openImage(page)
  await adjust(page, '锐化', 100)
  const sharp = await exported(page)
  expect(sharp.at(-1)[0]).toBeLessThan(80)
  expect(sharp.at()[0]).toBeGreaterThan(160)
  expect(sharp.at(-90)).toEqual([80, 80, 80, 128])
  expect.soft(sharp.at(-112)).toEqual([80, 80, 80, 128])
  expect(sharp.at(-128)).toEqual([0, 0, 0, 0])
  expect(sharp.at(127, 63)).toEqual([160, 160, 160, 255])
  await adjust(page, '模糊', 20)
  const soft = await exported(page)
  expect(soft.at(-10)[0]).toBeGreaterThan(80)
  expect(soft.at(10)[0]).toBeLessThan(160)
  expect(soft.at(-10)[0]).toBeLessThan(soft.at(10)[0])
  expect(soft.at(-113)[3]).toBeGreaterThan(0)
  expect(soft.at(-112)[3]).toBeLessThan(128)
  expect(soft.at(127, 63)).toEqual([160, 160, 160, 255])
  expect(soft.at(128)).toEqual([0, 0, 0, 0])
  await page.keyboard.press('Control+z')
  await expect(field(page, '模糊')).toHaveValue('0')
  expect((await exported(page)).data.equals(sharp.data)).toBe(true)
  await page.keyboard.press('Control+y')
  await button(page, '重置调整').click()
  for (const name of ['锐化', '模糊']) await expect(field(page, name)).toHaveValue('0')
  const reset = await exported(page)
  expect(reset.at(-1)).toEqual([80, 80, 80, 255])
  expect(reset.at()).toEqual([160, 160, 160, 255])
  await page.keyboard.press('Control+z')
  expect((await exported(page)).data.equals(soft.data)).toBe(true)
})

test('changing only covered pixels cannot affect adjacent pixels through sharpen or blur', async ({
  context,
}) => {
  const outputs = []
  for (const secret of [0, 255]) {
    const page = await context.newPage()
    await page.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
    const { x, y } = await openImage(page, secret)
    await adjust(page, '曝光', 100)
    await adjust(page, '锐化', 100)
    const sharp = await exported(page)
    await adjust(page, '模糊', 12)
    const soft = await exported(page)
    for (const image of [sharp, soft]) {
      expect(image.at()).toEqual([17, 17, 17, 255])
      expect(image.at(-33)[0]).not.toBe(17)
      expect(image.at(32)[0]).not.toBe(17)
    }
    expect(soft.at(100)).toEqual([255, 255, 255, 255])
    expect(soft.at(0, -36)[0]).toBeLessThan(255)
    await page.keyboard.press('i')
    for (const [dx, dy] of [
      [0, 0],
      [0, -36],
      [-90, 0],
    ]) {
      await page.mouse.click(x + dx, y + dy)
      const pixel = soft.at(dx, dy)
      await expect(field(page, '已取颜色')).toHaveValue(
        '#' + Buffer.from(pixel.slice(0, 3)).toString('hex').toUpperCase(),
      )
      await expect(field(page, '已取 Alpha')).toHaveText(String(pixel[3]))
    }
    outputs.push({ sharp, soft })
    await page.close()
  }
  for (const key of ['sharp', 'soft'] as const)
    expect(outputs[0][key].data.equals(outputs[1][key].data), key).toBe(true)
})

test('detail controls reject negative and over-limit values without creating history', async ({
  page,
}) => {
  await openImage(page)
  for (const [name, limit] of [
    ['锐化', 100],
    ['模糊', 20],
  ] as const) {
    const input = field(page, name)
    for (const value of [-1, limit + 1]) {
      await input.fill(String(value))
      await input.press('Enter')
      await expect(input).toHaveValue('0')
    }
  }
  await expect(button(page, '重置调整')).toBeDisabled()
  await field(page, '模糊').blur()
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
})

test('solid brush hides pixel centres inside its radius before neighbourhood sampling', async ({
  page,
}) => {
  await page.goto('/')
  const diffs = await page.evaluate(async () => {
    const path = '/src/privacy.ts'
    const { protectedSource } = (await import(path)) as typeof import('../src/privacy')
    const layer: Layer = {
      id: 'brush',
      name: 'brush',
      x: 0,
      y: 0,
      width: 64,
      height: 64,
      rotation: 0,
      opacity: 1,
      visible: true,
      redactions: [
        {
          id: 'dot',
          effect: 'solid',
          kind: 'brush',
          points: [{ x: 0.5, y: 0.5 }],
          color: '#111111',
          brushSize: 16,
          strength: 8,
        },
      ],
    }
    const inside = (i: number) => Math.hypot((i % 64) + 0.5 - 32, Math.floor(i / 64) + 0.5 - 32) < 8
    const inputs: HTMLImageElement[] = []
    for (const secret of [0, 255]) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      const ctx = canvas.getContext('2d')!
      const raw = ctx.createImageData(64, 64)
      for (let i = 0; i < 64 * 64; i++) {
        const c = inside(i) ? secret : 128
        raw.data.set([c, c, c, 255], 4 * i)
      }
      ctx.putImageData(raw, 0, 0)
      const img = new Image()
      img.src = canvas.toDataURL()
      await img.decode()
      inputs.push(img)
    }
    return [{ sharpness: 100 }, { blur: 4 }, { sharpness: 100, blur: 4 }].map((adjustments) => {
      const [a, b] = inputs.map((img) => {
        const out = protectedSource({ ...layer, adjustments }, img) as HTMLCanvasElement
        return out.getContext('2d')!.getImageData(0, 0, 64, 64).data
      })
      let hidden = 0,
        outside = 0
      for (let i = 0; i < 64 * 64; i++) {
        if (a.subarray(4 * i, 4 * i + 4).some((v, j) => v !== b[4 * i + j])) {
          if (inside(i)) hidden++
          else outside++
        }
      }
      return { adjustments, hidden, outside }
    })
  })
  for (const diff of diffs)
    expect.soft(diff, JSON.stringify(diff.adjustments)).toMatchObject({ hidden: 0, outside: 0 })
})
