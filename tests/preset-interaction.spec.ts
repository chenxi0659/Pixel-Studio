import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'

function photo(name: string, color: number[]) {
  const image = new PNG({ width: 60, height: 40 })
  for (let i = 0; i < image.data.length; i += 4) image.data.set(color, i)
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(image) }
}

const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]
const longName = `蓝色风景${'家庭旅行'.repeat(10)}.png`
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
  await enterEditor(page)
  const pending = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await pending).setFiles([photo('红.png', red), photo(longName, blue)])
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
  for (const format of ['PNG', 'JPEG', 'WebP']) {
    await expect(button(page, `导出 ${format}`)).toBeDisabled()
  }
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

test('父级四个外延角点按屏幕像素命中，等比缩放时对角保持固定', async ({ page }) => {
  await preview(page)
  await button(page, '应用预设').click()
  await button(page, '缩放比例').click()
  await page.getByRole('menuitem', { name: '150%' }).click()
  const point = await board(page)
  const { project, view } = await current(page)
  expect(view.zoom).toBe(1.5)
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const [x, y] = point(dx > 0 ? 400 : 0, dy > 0 ? 240 : 0)
      await page.mouse.move(x + dx * 4, y + dy * 4)
      await page.mouse.down()
      await page.mouse.move(x - dx * 75, y - dy * 45, { steps: 5 })
      await page.mouse.up()
      const afterDrag = await current(page)
      const resized = afterDrag.project.layers[0]
      expect(resized.width).toBeLessThan(370)
      expect(resized.width / resized.height).toBeCloseTo(400 / 240, 9)
      expect(resized.x - (dx * resized.width) / 2).toBeCloseTo(dx > 0 ? 0 : 400, 6)
      expect(resized.y - (dy * resized.height) / 2).toBeCloseTo(dy > 0 ? 0 : 240, 6)
      await page.keyboard.press('Control+z')
      expect((await current(page)).project).toEqual(project)
      await page.keyboard.press('Control+y')
      expect(await current(page)).toEqual(afterDrag)
      await page.keyboard.press('Control+z')
      expect((await current(page)).project).toEqual(project)
    }
  }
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
  expect((await current(page)).project).toEqual(mixed.project)
  await page.keyboard.press('Delete')
  const released = await current(page)
  const ids = mixed.project.layers.flatMap((l) => l.preset!.windows.map((w) => w.image.id))
  expect(released.project.layers.map((layer) => layer.id)).toEqual(ids)
  expect(released.selectedIds).toEqual(ids)
  await page.keyboard.press('Control+z')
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

test('最小窗口与 260px 右栏下可选布局、切换子图、输入缩放和应用预设', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  const separator = page.getByRole('separator', { name: '调整面板宽度' })
  for (let i = 0; i < 3; i++) await separator.press('ArrowRight')
  await expect(separator).toHaveAttribute('aria-valuenow', '260')
  const editor = page.locator('.ps-preset-editor')
  const overflow = () => editor.evaluate((el) => el.scrollWidth - el.clientWidth)
  await button(page, '快速拼图').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('预设间距').fill('12')
  await expect(dialog.getByRole('status')).toHaveText('10 / 10 款可用')
  const card = dialog.locator('[data-preset-layout]').last()
  await card.scrollIntoViewIfNeeded()
  await expect(card).toBeInViewport({ ratio: 0.99 })
  await card.click()
  await expect(editor).toHaveAttribute('data-target', 'window')
  expect.soft(await overflow()).toBe(0)
  await button(page, '更换布局').click()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, '应用预设')).toBeInViewport()
  const list = page.locator('.ps-preset-list .ps-list')
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  const child = button(page, `编辑子图 2 · ${longName}`)
  await expect(child).toHaveAttribute('title', `子图 2 · ${longName}`)
  await child.click()
  await expect(editor).toHaveAttribute('data-target', 'image')
  expect.soft(await overflow()).toBe(0)
  const scale = editor.getByLabel('图片缩放')
  expect.soft(await scale.evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(40)
  await scale.fill('125.5')
  await scale.press('Enter')
  await expect(scale).toHaveValue('125.5')
  const preview = (await current(page)).presetEdit!.parent
  await button(page, '应用预设').click()
  expect((await current(page)).project.layers).toEqual([preview])
  await button(page, '编辑预设').click()
  await button(page, '退出编辑').click()
  expect((await current(page)).presetEdit).toBeNull()
})

test('重选相同布局关闭弹窗并保留重做，移动图片后重选仍可重新铺满', async ({ page }) => {
  await preview(page)
  await button(page, '应用预设').click()
  await button(page, '编辑预设').click()
  const original = (await current(page)).project
  await button(page, '图片').click()
  await page.keyboard.press('ArrowLeft')
  const moved = (await current(page)).project
  expect(moved).not.toEqual(original)
  await page.keyboard.press('Control+z')
  await button(page, '窗口').click()
  async function chooseAgain() {
    await button(page, '更换布局').click()
    await button(page, '左右等分').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await chooseAgain()
  expect((await current(page)).canRedo).toBe(true)
  await page.keyboard.press('Control+y')
  expect((await current(page)).project).toEqual(moved)
  await chooseAgain()
  expect((await current(page)).project).toEqual(original)
  await page.keyboard.press('Control+z')
  expect((await current(page)).project).toEqual(moved)
})

test('反向多选重叠的预设后双击，按实际层序编辑最上方副本', async ({ page }) => {
  await preview(page)
  await button(page, '应用预设').click()
  await page.keyboard.press('Control+d')
  const [original, copy] = (await current(page)).project.layers
  await page.locator(`[data-layer="${original.id}"] .ps-name`).click({ modifiers: ['Control'] })
  expect((await current(page)).selectedIds).toEqual([copy.id, original.id])
  const point = await board(page)
  await page.mouse.dblclick(...point(300, 125))
  const { presetEdit } = await current(page)
  expect(presetEdit?.parent.id).toBe(copy.id)
  expect(presetEdit?.windowId).toBe(copy.preset!.windows[1].id)
})

test('连续滚轮以各次指针为锚点预览，停止后只提交一步，Esc 取消未完滚动', async ({ page }) => {
  await preview(page)
  await button(page, '应用预设').click()
  await page.locator('[data-preset-window] button').last().click()
  const initial = await current(page)
  const point = await board(page)
  const wheel = () =>
    page.locator('canvas.upper-canvas').evaluate(
      (canvas, points) => {
        for (const [clientX, clientY] of points) {
          canvas.dispatchEvent(
            new WheelEvent('wheel', {
              clientX,
              clientY,
              deltaY: -1,
              bubbles: true,
              cancelable: true,
            }),
          )
        }
      },
      Array.from({ length: 90 }, (_, i) => (i < 45 ? point(250, 100) : point(350, 140))),
    )
  await wheel()
  const pending = await current(page)
  expect(pending.dragging).toBe(true)
  expect(pending.project).toEqual(initial.project)
  await page.keyboard.press('Escape')
  expect(await current(page)).toEqual(initial)
  await wheel()
  await expect.poll(async () => (await current(page)).dragging).toBe(false)
  const zoomed = await current(page)
  const before = initial.project.layers[0].preset!.windows[1].image
  const after = zoomed.project.layers[0].preset!.windows[1].image
  const factor = Math.exp(45 * 0.0018)
  expect(after.width).toBeCloseTo(before.width * factor ** 2, 6)
  expect(after.x).toBeCloseTo(350 + (250 + (before.x - 250) * factor - 350) * factor, 0)
  await page.keyboard.press('Control+z')
  expect((await current(page)).project).toEqual(initial.project)
  await page.keyboard.press('Control+z')
  expect((await current(page)).project.version).toBe(2)
})

test('窗口八个控制点逐一向内拖动，只改对应边且每次可一步撤销', async ({ page }) => {
  await preview(page)
  await button(page, '应用预设').click()
  await button(page, '编辑预设').click()
  await page.keyboard.press('1')
  const point = await board(page)
  const { project } = await current(page)
  const [first, neighbor] = project.layers[0].preset!.windows
  // 左右等分 400 × 240 画板，首窗中心为 (100, 120)。
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      if (!dx && !dy) continue
      await test.step(`控制点方向 (${dx}, ${dy})`, async () => {
        const x = 100 + dx * 100
        const y = 120 + dy * 120
        await page.mouse.move(...point(x, y))
        await page.mouse.down()
        await page.mouse.move(...point(x - dx * 32, y - dy * 24), { steps: 4 })
        await page.mouse.up()
        const [changed, other] = (await current(page)).project.layers[0].preset!.windows
        expect(changed.frame).toEqual({
          left: dx < 0 ? 32 : 0,
          top: dy < 0 ? 24 : 0,
          right: dx > 0 ? 168 : 200,
          bottom: dy > 0 ? 216 : 240,
        })
        expect(changed.image).toEqual(first.image)
        expect(other).toEqual(neighbor)
        await page.keyboard.press('Control+z')
        expect((await current(page)).project).toEqual(project)
      })
    }
  }
})

test('窗口外框之外的固定背景可点选整体，透明时同一位置不命中', async ({ page }) => {
  await preview(page)
  const point = await board(page)
  await page.mouse.move(...point(0, 120))
  await page.mouse.down()
  await page.mouse.move(...point(80, 120), { steps: 4 })
  await page.mouse.up()
  await button(page, '纯色').click()
  await button(page, '应用预设').click()
  const parent = (await current(page)).project.layers[0]
  expect(parent.x - parent.width / 2).toBeGreaterThan(40)
  const clickBackground = async () => {
    await button(page, '画布属性').click()
    expect((await current(page)).selectedIds).toEqual([])
    await page.mouse.click(...point(40, 120))
    return (await current(page)).selectedIds
  }
  expect(await clickBackground()).toEqual([parent.id])
  await button(page, '编辑预设').click()
  await page.getByLabel('背景图片来源').selectOption(parent.preset!.windows[0].image.id)
  await button(page, '退出编辑').click()
  expect((await output(page))(40, 120)).toEqual(red)
  expect(await clickBackground()).toEqual([parent.id])
  await button(page, '编辑预设').click()
  await button(page, '透明').click()
  await button(page, '退出编辑').click()
  expect((await output(page))(40, 120)).toEqual([0, 0, 0, 0])
  expect(await clickBackground()).toEqual([])
})
