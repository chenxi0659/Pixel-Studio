import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const layers = (page: Page) => page.locator('[data-layer]')
const row = (page: Page, n: number) => layers(page).getByText('序号 ' + n, { exact: true })
const red = [255, 69, 58, 255]
const clear = [0, 0, 0, 0]

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
})

async function gesture(
  page: Page,
  from: [number, number],
  to?: [number, number],
  mode?: 'pan' | 'cancel',
) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('Missing Fabric canvas')
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  const button = mode === 'pan' ? 'middle' : 'left'
  await page.mouse.move(x + from[0], y + from[1])
  await page.mouse.down({ button })
  if (to) await page.mouse.move(x + to[0], y + to[1], { steps: 6 })
  if (mode === 'cancel') await page.keyboard.press('Escape')
  await page.mouse.up({ button })
}

async function edit(page: Page, name: string, value: number) {
  await field(page, name).fill(String(value))
  await field(page, name).press('Enter')
  await expect(field(page, name)).toHaveValue(String(value))
}

async function pixels(page: Page) {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const { data, width, height } = PNG.sync.read(await readFile(await (await next).path()))
  await expect(page.locator('.operation')).toHaveCount(0)
  expect([width, height]).toEqual([1920, 1080])
  return (x: number, y: number) => {
    const i = ((height / 2 + y) * width + width / 2 + x) * 4
    return Array.from(data.subarray(i, i + 4))
  }
}

test('numbering ignores cancelled drags and follows undo and redo branches', async ({ page }) => {
  await button(page, '绘制标注 (A)').click()
  await button(page, '序号标记').click()
  await gesture(page, [-140, 0])
  await gesture(page, [0, -120], [0, 0], 'cancel')
  await expect(layers(page)).toHaveCount(1)
  await gesture(page, [0, 120], [140, 0])
  await expect(row(page, 2)).toBeVisible()
  const at = await pixels(page)
  expect(at(-140, 26)).toEqual(red)
  expect(at(140, 26)).toEqual(red)
  expect(at(0, 0)).toEqual(clear)
  expect(at(0, 120)).toEqual(clear)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(1)
  await page.keyboard.press('Control+y')
  await expect(row(page, 2)).toBeVisible()
  await page.keyboard.press('Control+z')
  await gesture(page, [0, 0])
  await expect(row(page, 2)).toBeVisible()
  const after = await pixels(page)
  expect(after(140, 26)).toEqual(clear)
  expect(after(0, 26)).toEqual(red)
})

test('a four-digit label is centred in the exported circle and changes contrast on dark fill', async ({
  page,
}) => {
  await page.keyboard.press('n')
  await gesture(page, [0, 0])
  await page.keyboard.press('v')
  await row(page, 1).click()
  await edit(page, '编号', 8888)
  await edit(page, '标记直径', 160)
  await field(page, '标记底色').fill('#102030')
  const at = await pixels(page)
  expect(at(0, 75)).toEqual([16, 32, 48, 255])
  expect(at(75, 75)).toEqual(clear)
  expect(at(0, 82)).toEqual(clear)
  // Inspect the visible glyph bounds, not font-specific antialiased edge values.
  const columns = new Set<number>()
  let top = 80,
    bottom = -80
  for (let y = -80; y < 80; y++)
    for (let x = -80; x < 80; x++) {
      if (!at(x, y).every((v) => v >= 200)) continue
      columns.add(x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  expect(columns.size).toBeGreaterThan(55)
  const left = Math.min(...columns),
    right = Math.max(...columns)
  expect(columns.size).toBeLessThan(140)
  expect(Math.abs((left + right + 1) / 2)).toBeLessThan(3)
  expect(Math.abs((top + bottom + 1) / 2)).toBeLessThan(3)
  expect([...columns].filter((x) => !columns.has(x - 1))).toHaveLength(4)
  await page.keyboard.press('Control+z')
  const restored = await pixels(page)
  expect(restored(0, 75)).toEqual(red)
  const middleColumn = [...columns].find((x) => at(x, 0)[0] > 200)
  expect(middleColumn).toBeDefined()
  expect(restored(middleColumn!, 0)[0]).toBeLessThan(60)
})

test('80% zoom and middle-button pan map a marker to exact project pixels', async ({ page }) => {
  await button(page, '缩小').click()
  await expect(field(page, '缩放比例')).toHaveText('80%')
  await page.keyboard.press('n')
  await edit(page, '标记直径', 100)
  await gesture(page, [0, 0], [80, -40], 'pan')
  await gesture(page, [160, 40])
  await expect(layers(page)).toHaveCount(1)
  await page.keyboard.press('v')
  await row(page, 1).click()
  await expect(field(page, '位置 X')).toHaveValue('1060')
  await expect(field(page, '位置 Y')).toHaveValue('640')
  await page.keyboard.press('0')
  const at = await pixels(page)
  for (const d of [-1, 1]) {
    expect(at(100 + 47 * d, 100)).toEqual(red)
    expect(at(100, 100 + 47 * d)).toEqual(red)
    expect(at(100 + 53 * d, 100)).toEqual(clear)
    expect(at(100, 100 + 53 * d)).toEqual(clear)
  }
})

test('copies retain their number but edits are independent and inform subsequent placements', async ({
  page,
}) => {
  await page.keyboard.press('n')
  await gesture(page, [-120, 0])
  await page.keyboard.press('v')
  await row(page, 1).click()
  await expect(button(page, '裁剪 (C)')).toBeDisabled()
  await expect(button(page, '打码 (R)')).toBeDisabled()
  await page.keyboard.press('Control+d')
  await expect(layers(page)).toHaveCount(2)
  await expect(field(page, '编号')).toHaveValue('1')
  await edit(page, '编号', 42)
  await expect(layers(page).getByText('序号 42 副本', { exact: true })).toBeVisible()
  await edit(page, '位置 X', 1080)
  await edit(page, '位置 Y', 540)
  await field(page, '标记底色').fill('#004488')
  await row(page, 1).click()
  await expect(field(page, '编号')).toHaveValue('1')
  await page.keyboard.press('n')
  await gesture(page, [0, 0])
  await expect(row(page, 43)).toBeVisible()
  const at = await pixels(page)
  expect(at(-120, 26)).toEqual(red)
  expect(at(120, 26)).toEqual([0, 68, 136, 255])
  expect(at(0, 26)).toEqual(red)
})

test('manual numbering rejects fractions and rolls over to the first unused number', async ({
  page,
}) => {
  await page.keyboard.press('n')
  await gesture(page, [-150, 0])
  await gesture(page, [0, 0])
  await page.keyboard.press('v')
  await row(page, 2).click()
  for (const invalid of ['1.5', '0', '10000']) {
    const number = field(page, '编号')
    await number.fill(invalid)
    await number.press('Enter')
    await expect(number).toHaveValue('2')
  }
  await edit(page, '编号', 9999)
  await page.keyboard.press('n')
  await gesture(page, [150, 0])
  await expect(row(page, 1)).toBeVisible()
  await expect(row(page, 9999)).toBeVisible()
  await expect(row(page, 2)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(row(page, 2)).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(row(page, 2)).toBeVisible()
  await expect(row(page, 9999)).toHaveCount(0)
})

test('a minimum diameter marker constrains group resizing without shifting the anchor', async ({
  page,
}) => {
  await page.keyboard.press('n')
  await edit(page, '标记直径', 16)
  await gesture(page, [-80, 0])
  await gesture(page, [80, 0])
  await page.keyboard.press('v')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await gesture(page, [88, 8], [5, 1])
  const at = await pixels(page)
  expect(at(-80, 6)).toEqual(red)
  expect(at(80, 6)).toEqual(red)
  expect(at(-92, -5)).toEqual(clear)
  await gesture(page, [88, 8], [176, 16])
  const bigger = await pixels(page)
  expect(bigger(160, 10)).toEqual(red)
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(80, 6)).toEqual(red)
})

test('opacity applies to the whole marker once, including the numeric label', async ({ page }) => {
  await page.keyboard.press('n')
  await gesture(page, [0, 0])
  await page.keyboard.press('v')
  await row(page, 1).click()
  await edit(page, '不透明度', 50)
  const at = await pixels(page)
  const band = Array.from({ length: 41 }, (_, i) => at(i - 20, 0))
  expect(band.some(([r]) => r < 40)).toBe(true)
  expect(band.every((p) => Math.abs(p[3] - 128) <= 1)).toBe(true)
})

test('lost marker buffers do not corrupt the preview or hide the next layer', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const result = await page.evaluate(async () => {
    const renderer = '/tests/renderer.ts'
    const markers = '/src/marker.ts'
    const { useEditor } = (await import(renderer)) as typeof import('./renderer')
    const { makeMarker } = (await import(markers)) as typeof import('../src/marker')
    const get = useEditor.getState
    const first = makeMarker({ diameter: 100, color: '#ff0000' }, 8, { x: 64, y: 64 })
    first.opacity = 0.5
    const next = makeMarker({ diameter: 24, color: '#0000ff' }, 2, { x: 110, y: 106 })
    const screen = document.querySelector<HTMLCanvasElement>('.lower-canvas')!.getContext('2d')!
    const frame = async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const { x, y, zoom } = get().view
      const at = (u: number, v: number) =>
        Array.from(screen.getImageData(x + u * zoom, y + v * zoom, 1, 1).data)
      return {
        first: at(24, 64),
        next: at(102, 106),
        identity: screen.getTransform().isIdentity,
        alpha: screen.globalAlpha,
        warning: !!document.querySelector('.ps-preview-warning'),
      }
    }
    get().loadProject({ version: 1, width: 128, height: 128, layers: [first, next] })
    const initial = await frame()
    const proto = CanvasRenderingContext2D.prototype
    const original = proto.isContextLost
    let lost: HTMLCanvasElement | undefined
    let persistent = false
    proto.isContextLost = function () {
      if (this.canvas.width !== 200) return original.call(this)
      lost ??= this.canvas
      return persistent || this.canvas === lost
    }
    get().patch(first.id, { y: 65 })
    const retried = await frame()
    persistent = true
    get().undo()
    const failed = await frame()
    proto.isContextLost = original
    get().redo()
    const recovered = await frame()
    return { initial, retried, failed, recovered, injected: !!lost }
  })
  expect(errors).toEqual([])
  expect(result.injected).toBe(true)
  for (const frame of [result.initial, result.retried, result.failed, result.recovered]) {
    expect(frame).toMatchObject({ next: [0, 0, 255, 255], identity: true, alpha: 1 })
  }
  expect(result.failed.warning).toBe(true)
  for (const frame of [result.initial, result.retried, result.recovered]) {
    expect(frame.warning).toBe(false)
    expect(frame.first[0] - frame.first[1]).toBeGreaterThan(110)
  }
})
