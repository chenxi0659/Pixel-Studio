import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

function photo(name: string, color: number[]) {
  const image = new PNG({ width: 60, height: 40 })
  for (let i = 0; i < image.data.length; i += 4) image.data.set(color, i)
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(image) }
}

const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function current(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, presetEdit, presetGesture, selectedIds, view, tool, canRedo } =
      useEditor.getState()
    return { project, presetEdit, dragging: !!presetGesture, selectedIds, view, tool, canRedo }
  })
}

async function board(page: Page) {
  const { view } = await current(page)
  const box = (await page.locator('canvas.upper-canvas').boundingBox())!
  return (x: number, y: number) =>
    [box.x + view.x + x * view.zoom, box.y + view.y + y * view.zoom] as const
}

async function preview(page: Page) {
  await button(page, '快速拼图').click()
  const dialog = page.getByRole('dialog')
  // The SVG thumbnail is intentionally inside an aria-hidden wrapper because
  // the layout button already exposes the accessible name. Assert the visual
  // geometry through the layout card instead of querying the accessibility tree.
  await expect(dialog.locator('[data-preset-layout] svg')).toHaveCount(10)
  await dialog.getByRole('button', { name: /左右等分/ }).click()
  await expect(button(page, '应用预设')).toBeVisible()
}

async function output(page: Page) {
  const pending = page.waitForEvent('download')
  await page.keyboard.press('Control+e')
  const png = PNG.sync.read(await readFile(await (await pending).path()))
  await expect(page.locator('.operation')).toHaveCount(0)
  expect([png.width, png.height]).toEqual([400, 240])
  return (x: number, y: number) => {
    const i = (y * png.width + x) * 4
    return Array.from(png.data.subarray(i, i + 4))
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  const pending = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await pending).setFiles([photo('红.png', red), photo('蓝.png', blue)])
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    useEditor.getState().resize(400, 240)
  })
  await page.keyboard.press('Control+a')
})

test('预览保留原项目，阻断菜单、键盘与拖入；Esc 先取消手势再取消预览', async ({ page }) => {
  const original = await current(page)
  const files: string[] = []
  page.on('filechooser', () => files.push('file'))
  page.on('download', () => files.push('download'))
  await preview(page)
  await expect(page.locator('header').getByText('导出 PNG')).toBeDisabled()
  await expect(page.locator('header').getByText('导入图片')).toBeDisabled()
  const point = await board(page)
  const initial = (await current(page)).presetEdit!
  await page.mouse.move(...point(100, 110))
  await page.mouse.down()
  await page.mouse.move(...point(74, 93), { steps: 4 })
  expect((await current(page)).dragging).toBe(true)
  expect((await current(page)).presetEdit).not.toEqual(initial)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect((await current(page)).presetEdit).toEqual(initial)
  for (const key of [
    'Control+s',
    'Control+o',
    'Control+e',
    'Control+i',
    'Control+z',
    'Control+d',
    'Control+g',
    'Delete',
    't',
    'n',
    'r',
    'c',
  ])
    await page.keyboard.press(key)
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['bad'], '坏图.png', { type: 'image/png' }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }))
  })
  await expect(page.getByText(/请先应用或取消预览/)).toBeVisible()
  expect(files).toEqual([])
  expect(await current(page)).toEqual({ ...original, presetEdit: initial })
  await page.keyboard.press('Escape')
  expect(await current(page)).toEqual(original)
})

test('真实拖动只缩当前窗口，应用、撤销、重做与 PNG 一致；双击可继续编辑', async ({ page }) => {
  const original = await current(page)
  await preview(page)
  const point = await board(page)
  const windows = (await current(page)).presetEdit!.parent.preset.windows
  const { right } = windows[0].frame
  await page.mouse.move(...point(right, 120))
  await page.mouse.down()
  await page.mouse.move(...point(right - 60, 120), { steps: 6 })
  await page.mouse.up()
  const resized = await current(page)
  const mask = resized.presetEdit!.parent.preset
  expect(mask.windows[0].frame.right).toBeCloseTo(right - 60, 0)
  expect(mask.windows[0].image).toEqual(windows[0].image)
  expect(mask.windows[1]).toEqual(windows[1])
  expect(resized.project).toEqual(original.project)
  await button(page, '应用预设').click()
  const applied = await current(page)
  expect(applied.presetEdit).toBeNull()
  expect(applied.project.version).toBe(3)
  expect(applied.project.layers).toEqual([resized.presetEdit!.parent])
  const pixel = await output(page)
  expect(pixel(42, 110)).toEqual(red)
  expect(pixel(right - 35, 110)).toEqual([0, 0, 0, 0])
  expect(pixel(310, 110)).toEqual(blue)
  await page.keyboard.press('Control+z')
  expect(await current(page)).toEqual({ ...original, canRedo: true })
  await page.keyboard.press('Control+y')
  expect(await current(page)).toEqual(applied)
  await page.mouse.dblclick(...point(80, 110))
  expect((await current(page)).presetEdit?.mode).toBe('edit')
  await page.mouse.move(...point(70, 110))
  await page.mouse.down()
  await page.mouse.move(...point(380, 110), { steps: 10 })
  await page.mouse.up()
  const moved = (await current(page)).project.layers[0].preset!.windows
  expect(moved[0].frame.right).toBe(windows[1].frame.left)
  expect(moved[1]).toEqual(windows[1])
  await page.keyboard.press('Control+z')
  expect((await current(page)).project).toEqual(applied.project)
  await page.keyboard.press('Escape')
  expect((await current(page)).presetEdit).toBeNull()
})

test('父级角点在 Shift 下仍等比，移动和混选均保留窗口局部数据', async ({ page }) => {
  await preview(page)
  await button(page, '应用预设').click()
  const point = await board(page)
  const original = (await current(page)).project.layers[0]
  await page.keyboard.down('Shift')
  await page.mouse.move(...point(400, 240))
  await page.mouse.down()
  await page.mouse.move(...point(318, 213), { steps: 7 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const resized = (await current(page)).project.layers[0]
  expect(resized.width).toBeLessThan(original.width - 10)
  expect(resized.width / resized.height).toBeCloseTo(400 / 240, 9)
  expect(resized.preset!.windows).toEqual(original.preset!.windows)
  expect(resized.rotation).toBe(0)
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Control+a')
  const mixed = await current(page)
  expect(mixed.selectedIds).toHaveLength(2)
  await page.keyboard.press('Control+g')
  await page.keyboard.press('Delete')
  expect((await current(page)).project).toEqual(mixed.project)
  await page.keyboard.down('Alt')
  await page.mouse.move(...point(120, 90))
  await page.mouse.down()
  await page.mouse.move(...point(150, 96), { steps: 6 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  const translated = await current(page)
  for (const [i, parent] of translated.project.layers.entries()) {
    const before = mixed.project.layers[i]
    expect(parent.x - before.x).toBeCloseTo(30, 0)
    expect(parent.y - before.y).toBeCloseTo(6, 0)
    expect(parent.width).toBeCloseTo(before.width, 8)
    expect(parent.preset!.windows).toEqual(before.preset!.windows)
  }
  await page.keyboard.press('Control+z')
  expect((await current(page)).project).toEqual(mixed.project)
})
