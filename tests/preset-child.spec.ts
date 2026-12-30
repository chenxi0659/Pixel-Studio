import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { openArchive } from './budget-project'
import { enterEditor } from './enterEditor'
import { download } from './png-helpers'

const blue = [0, 0, 255, 255]
const cyan = [0, 255, 255, 255]
const orange = [255, 128, 0, 255]
const redPixel = [255, 0, 0, 255]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const first = '编辑子图 1 · 蓝.png'
const second = '编辑子图 2 · 双色.png'

function picture(name: string, left: number[], right = left) {
  const image = new PNG({ width: 80, height: 80 })
  for (let i = 0; i < image.width * image.height; i++)
    image.data.set(i % image.width < image.width / 2 ? left : right, i * 4)
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(image) }
}

async function enter(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.press('Enter')
}

async function current(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, view, selectedIds } = useEditor.getState()
    const [parent] = project.layers
    if (!parent?.preset || project.layers.length !== 1) throw Error('应只有一个预设父层')
    return { mask: parent.preset, view, selectedIds }
  })
}

// Read the live Fabric surface halfway down the board, away from selection outlines.
async function pixels(page: Page, xs: number[], expected: number[][]) {
  const { view } = await state(page)
  await expect
    .poll(() =>
      page.locator('canvas.lower-canvas').evaluate(
        (canvas: HTMLCanvasElement, { xs, view }) => {
          const ctx = canvas.getContext('2d')!
          const y = (view.y + 120 * view.zoom) * devicePixelRatio
          return xs.map((x) => {
            const u = (view.x + x * view.zoom) * devicePixelRatio
            return Array.from(ctx.getImageData(u, y, 1, 1).data)
          })
        },
        { xs, view },
      ),
    )
    .toEqual(expected)
}

const saved = { tag: '@reopen' }

test.beforeEach(async ({ page }, info) => {
  // Browser downloads leave the document dirty. Reopen the archive without a competing draft.
  if (info.tags.includes(saved.tag))
    await page.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
  await page.goto('/')
  await enterEditor(page)
  await enter(page, '画布宽度', 480)
  await enter(page, '画布高度', 240)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await chooser).setFiles([picture('蓝.png', blue), picture('双色.png', cyan, orange)])
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await button(page, '快速拼图').click()
  await page.getByRole('dialog').getByRole('button', { name: '左右等分' }).click()
  await button(page, '应用预设').click()
  await expect(button(page, '编辑预设')).toBeVisible()
})

async function state(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, presetEdit, selectedIds, canRedo, view } = useEditor.getState()
    return { project, presetEdit, selectedIds, canRedo, view }
  })
}

async function addRed(page: Page) {
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await chooser).setFiles(picture('红.png', redPixel))
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(page.locator('.operation')).toHaveCount(0)
  return (await state(page)).project.layers[1]
}

async function reopen(page: Page) {
  const saved = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const bytes = await readFile(await (await saved).path())
  await expect(page.locator('.operation')).toHaveCount(0)
  const { project } = await state(page)
  await openArchive(page, bytes, project.layers.length)
  expect((await state(page)).project).toEqual(JSON.parse(JSON.stringify(project)))
}

async function selectCount(page: Page, count: number, label: string) {
  await button(page, '调整图片数量').click()
  await page.getByLabel('目标图片数量').fill(String(count))
  await page.getByRole('checkbox', { name: label }).check()
  await button(page, '选择布局').click()
}

test('3F 数量输入与选图校验，返回选图保留选择，两张时不能单独分离', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await addRed(page)
  await button(page, second).click()
  await expect(button(page, '分离此图')).toBeDisabled()
  await button(page, '窗口').click()
  const before = await state(page)
  await button(page, '调整图片数量').click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByLabel('目标图片数量')
  const next = button(page, '选择布局')
  await expect(input).toHaveValue('2')
  for (const value of ['', '1', '2.5', '101', '2']) {
    await input.fill(value)
    await expect(next).toBeDisabled()
  }
  await input.fill('4')
  await expect(dialog.getByRole('alert')).toContainText('仅有 1 张')
  const photo = dialog.getByRole('checkbox', { name: /红.png/ })
  await photo.check()
  await expect(next).toBeDisabled()
  await input.fill('3')
  await expect(photo).not.toBeChecked()
  await page.keyboard.press('Tab')
  await expect(photo).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  await expect(next).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('heading')).toHaveText('选择重排布局')
  await page.getByLabel('预设间距').fill('512')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await button(page, '返回选图').click()
  await expect(photo).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await state(page)).toEqual(before)
})

test('3F 按住 Enter 选择布局只打开一次重排预览，松手后可正常取消', async ({ page }) => {
  await addRed(page)
  await button(page, first).click()
  await button(page, '窗口').click()
  await selectCount(page, 3, '普通图片 1 · 红.png')
  await expect(page.getByLabel('预设间距')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-preset-layout]').first()).toBeFocused()
  await page.keyboard.down('Enter')
  await expect(button(page, '取消')).toBeFocused()
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(page.locator('.ps-preset-editor h2')).toContainText('重排预览')
  await page.keyboard.press('Enter')
  await expect(button(page, '调整图片数量')).toBeFocused()
})

test('3F 增图预览移走顶层，取消复原画面，再次应用可一步撤销和重做', async ({ page }) => {
  const red = await addRed(page)
  await button(page, second).click()
  await button(page, '窗口').click()
  const before = await state(page)
  const [parent] = before.project.layers
  const line = [90, 220, 260, 410]
  const original = [blue, redPixel, redPixel, orange]
  const reflowed = [blue, cyan, orange, redPixel]
  await pixels(page, line, original)
  for (const cancel of [true, false]) {
    await selectCount(page, 3, '普通图片 1 · 红.png')
    await button(page, '横排三联').click()
    await expect(page.locator('.ps-preset-editor h2')).toContainText('重排预览')
    await expect(button(page, '取消')).toBeFocused()
    await expect(button(page, '调整图片数量')).toHaveCount(0)
    await expect(page.getByLabel('背景图片来源').locator(`option[value="${red.id}"]`)).toHaveCount(
      1,
    )
    await pixels(page, line, reflowed)
    await page.keyboard.press('Control+z')
    const preview = await state(page)
    expect(preview.project).toEqual(before.project)
    expect(preview.presetEdit!.parent.preset.windows[2].image.id).toBe(red.id)
    if (cancel) {
      await page.keyboard.press('Escape')
      await expect(button(page, '调整图片数量')).toBeFocused()
      await pixels(page, line, original)
      expect(await state(page)).toEqual(before)
    } else {
      await button(page, '应用预设').click()
      const result = await state(page)
      expect(result.project.layers).toEqual([preview.presetEdit!.parent])
      expect(result.selectedIds).toEqual([parent.id])
      await page.keyboard.press('Control+z')
      expect((await state(page)).project).toEqual(before.project)
      await pixels(page, line, original)
      await page.keyboard.press('Control+y')
      expect((await state(page)).project).toEqual(result.project)
      await pixels(page, line, reflowed)
    }
  }
})

test('3F 撤销增图后清空失效的换图来源，重做不恢复旧选择', async ({ page }) => {
  await addRed(page)
  await button(page, first).click()
  await button(page, '窗口').click()
  await selectCount(page, 3, '普通图片 1 · 红.png')
  await button(page, '横排三联').click()
  await button(page, '应用预设').click()
  await button(page, first).click()
  const source = page.getByLabel('更换图片来源')
  await source.selectOption({ label: '窗口 3 · 红.png' })
  await source.focus()
  await page.keyboard.press('Tab')
  await expect(button(page, '交换图片')).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-preset-window]')).toHaveCount(2)
  await expect(source).toHaveValue('')
  await expect(button(page, '交换图片')).toBeDisabled()
  await expect(page.getByRole('group', { name: '更换预设图片' })).toBeFocused()
  await page.keyboard.press('Control+y')
  await expect(page.locator('[data-preset-window]')).toHaveCount(3)
  await expect(source).toHaveValue('')
  await expect(button(page, '复用图片')).toBeDisabled()
})

test('3F 撤销减图时同一窗口换了图片或普通来源消失，清空选择且不抢外部焦点', async ({ page }) => {
  await addRed(page)
  await button(page, first).click()
  await button(page, '窗口').click()
  await selectCount(page, 3, '普通图片 1 · 红.png')
  await button(page, '横排三联').click()
  await button(page, '应用预设').click()
  await button(page, second).click()
  await button(page, '分离此图').click()
  await button(page, '左右等分').click()
  await button(page, '应用预设').click()
  await button(page, first).click()
  const source = page.getByLabel('更换图片来源')
  await source.selectOption({ label: '窗口 2 · 红.png' })
  const value = await source.inputValue()
  const outside = button(page, '退出编辑')
  await outside.focus()
  await page.keyboard.press('Control+z')
  await expect(source.locator(`option[value="${value}"]`)).toHaveText('窗口 2 · 双色.png')
  await expect(source).toHaveValue('')
  await expect(outside).toBeFocused()
  await page.keyboard.press('Control+y')
  await expect(source).toHaveValue('')
  await source.selectOption({ label: '1 · 双色.png' })
  await button(page, '替换图片').focus()
  await page.keyboard.press('Control+z')
  await expect(button(page, '替换图片')).toHaveCount(0)
  await expect(page.getByRole('group', { name: '更换预设图片' })).toBeFocused()
  await expect(source).toHaveValue('')
  await page.keyboard.press('Control+y')
  await expect(page.locator('[data-preset-window]')).toHaveCount(2)
  await expect(source).toHaveValue('')
})

test('3F 分离与减图预览，间距中可见移出图，应用后导出并重开', saved, async ({ page }) => {
  await addRed(page)
  await button(page, first).click()
  await button(page, '窗口').click()
  await selectCount(page, 3, '普通图片 1 · 红.png')
  await button(page, '横排三联').click()
  await button(page, '应用预设').click()
  await button(page, second).click()
  const before = await state(page)
  const [parent] = before.project.layers
  const [left, middle, right] = parent.preset!.windows
  await button(page, '分离此图').click()
  const choose = async () => {
    await page.getByLabel('预设间距').fill('80')
    await button(page, '左右等分').click()
    await pixels(page, [90, 220, 260, 410], [blue, cyan, orange, redPixel])
    return (await state(page)).presetEdit!
  }
  const separate = await choose()
  expect(separate.reflow!.released).toEqual([middle.image])
  expect(separate.parent.preset.windows.map((w) => w.image.id)).toEqual([
    left.image.id,
    right.image.id,
  ])
  await button(page, '取消').click()
  expect(await state(page)).toEqual(before)
  await button(page, '窗口').click()
  await selectCount(page, 2, '子图 2 · 双色.png')
  const reduce = await choose()
  expect(reduce.parent).toEqual(separate.parent)
  await button(page, '应用预设').click()
  const result = await state(page)
  expect(result.project.layers).toEqual([middle.image, reduce.parent])
  await page.keyboard.press('Control+z')
  expect((await state(page)).project).toEqual(before.project)
  await page.keyboard.press('Control+y')
  const png = await download(page, 480, 240, () => page.keyboard.press('Control+e'))
  expect(png.at(220, 120)).toEqual(cyan)
  expect(png.at(260, 120)).toEqual(orange)
  await reopen(page)
})

test('3F 交换子图可一步撤销，重做后保存并重开保留交换结果', saved, async ({ page }) => {
  const original = await state(page)
  const [left, right] = original.project.layers[0].preset!.windows
  await button(page, first).click()
  const source = page.getByLabel('更换图片来源')
  await source.selectOption(`window:${right.id}`)
  await button(page, '交换图片').click()
  const swapped = await current(page)
  expect(swapped.mask.windows.map((w) => w.image.id)).toEqual([right.image.id, left.image.id])
  await pixels(page, [60, 180, 360], [cyan, orange, blue])
  await page.keyboard.press('Control+z')
  expect((await state(page)).project).toEqual(original.project)
  await page.keyboard.press('Control+y')
  expect((await current(page)).mask).toEqual(swapped.mask)
  await button(page, '退出编辑').click()
  await reopen(page)
  await pixels(page, [60, 180, 360], [cyan, orange, blue])
})

test('3F 复用子图独立调色，旧图回到预设下方，导出和重开一致', saved, async ({ page }) => {
  const [left, right] = (await current(page)).mask.windows
  await button(page, first).click()
  const source = page.getByLabel('更换图片来源')
  await source.selectOption(`window:${right.id}`)
  await button(page, '交换图片').click()
  await page.keyboard.press('Control+z')
  expect((await state(page)).canRedo).toBe(true)
  await button(page, first).click()
  await source.selectOption(`window:${right.id}`)
  await button(page, '复用图片').click()
  const reused = await state(page)
  expect(reused.canRedo).toBe(false)
  const [released, parent] = reused.project.layers
  expect(released.id).toBe(left.image.id)
  expect(parent.preset!.windows[0].image.id).not.toBe(right.image.id)
  expect(parent.preset!.windows[0].image.assetId).toBe(right.image.assetId)
  await enter(page, '亮度', -75)
  const [copy, kept] = (await state(page)).project.layers[1].preset!.windows
  expect(copy.image.adjustments?.brightness).toBe(-75)
  expect(kept).toEqual(right)
  await button(page, '退出编辑').click()
  const png = await download(page, 480, 240, () => page.keyboard.press('Control+e'))
  expect(png.at(60, 120)).not.toEqual(cyan)
  expect(png.at(300, 120)).toEqual(cyan)
  await reopen(page)
})

test('3F 窄栏用普通图替换子图，撤销和重做还原层序与窗口', saved, async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  const separator = page.getByRole('separator', { name: '调整面板宽度' })
  for (let i = 0; i < 3; i++) await separator.press('ArrowRight')
  const red = await addRed(page)
  await button(page, second).click()
  const before = await state(page)
  const [left, right] = before.project.layers[0].preset!.windows
  await page.getByLabel('更换图片来源').selectOption(`layer:${red.id}`)
  await button(page, '替换图片').click()
  const after = await state(page)
  expect(after.project.layers.map((l) => l.id)).toEqual([right.image.id, before.selectedIds[0]])
  expect(after.presetEdit!.parent.preset.windows).toMatchObject([left, { image: { id: red.id } }])
  const editor = page.locator('.ps-preset-editor')
  expect(await editor.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await page.keyboard.press('Control+z')
  expect((await state(page)).project).toEqual(before.project)
  await page.keyboard.press('Control+y')
  expect((await state(page)).project).toEqual(after.project)
  await button(page, '退出编辑').click()
  const png = await download(page, 480, 240, () => page.keyboard.press('Control+e'))
  expect(png.at(360, 120)).toEqual([255, 0, 0, 255])
  await reopen(page)
  await pixels(page, [120, 360], [blue, redPixel])
})

test('点第二张子图后拖动和滚轮只改图片，逐步撤销重做并退出', async ({ page }) => {
  await enter(page, '预设宽度', 360)
  await button(page, '缩放比例').click()
  await page.getByRole('menuitem', { name: '150%' }).click()
  const initial = await current(page)
  const [neighbor, right] = initial.mask.windows
  await button(page, second).click()
  await expect(button(page, second)).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '图片')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('当前窗口')).toHaveValue(right.id)
  await expect(page.getByLabel('窗口宽度')).toHaveCount(0)
  await pixels(page, [150, 340, 367], [blue, orange, orange])

  // The parent is at 75% and the view at 150%. Drag 45, -18 CSS px = 40, -16 local px.
  const board = (await page.locator('.ps-board-overlay').boundingBox())!
  const x = board.x + 330 * 1.5
  const y = board.y + 120 * 1.5
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 45, y - 18, { steps: 8 })
  expect(await current(page)).toEqual(initial)
  await page.mouse.up()
  const moved = await current(page)
  const image = { ...right.image, x: right.image.x + 40, y: right.image.y - 16 }
  expect(moved).toEqual({
    ...initial,
    mask: { ...initial.mask, windows: [neighbor, { ...right, image }] },
  })
  await pixels(page, [150, 340, 367], [blue, cyan, orange])

  // Off-centre anchor (300, 150) on the board = (320, 160) inside the parent.
  await page.mouse.move(board.x + 300 * 1.5, board.y + 150 * 1.5)
  await page.mouse.wheel(0, -120)
  await pixels(page, [150, 367, 400], [blue, cyan, orange])
  await expect
    .poll(async () => (await current(page)).mask.windows[1].image.width)
    .toBeGreaterThan(image.width)
  const zoomed = await current(page)
  const enlarged = zoomed.mask.windows[1].image
  const factor = enlarged.width / image.width
  expect(factor).toBeGreaterThan(1)
  expect(enlarged.height / image.height).toBeCloseTo(factor, 8)
  expect(enlarged.x).toBeCloseTo(320 + (image.x - 320) * factor, 0)
  expect(enlarged.y).toBeCloseTo(160 + (image.y - 160) * factor, 0)
  expect(zoomed).toEqual({
    ...initial,
    mask: { ...initial.mask, windows: [neighbor, { ...right, image: enlarged }] },
  })
  for (const [key, expected] of [
    ['Control+z', moved],
    ['Control+z', initial],
    ['Control+y', moved],
    ['Control+y', zoomed],
  ] as const) {
    await page.keyboard.press(key)
    expect(await current(page)).toEqual(expected)
    await expect(button(page, second)).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, '图片')).toHaveAttribute('aria-pressed', 'true')
  }
  await page.keyboard.press('Escape')
  await expect(button(page, '编辑预设')).toBeVisible()
  expect(await current(page)).toEqual(zoomed)
  await button(page, second).click()
  await button(page, '重新铺满').click()
  expect(await current(page)).toEqual(initial)
  await page.keyboard.press('Control+z')
  expect(await current(page)).toEqual(zoomed)
})

test('右栏更换透明、纯色和图片背景；缩窗或修改来源后背景副本保持原样', async ({ page }) => {
  const { mask } = await current(page)
  await button(page, '编辑预设').click()
  await expect(button(page, '透明')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '纯色').click()
  await page.getByLabel('预设背景颜色').fill('#ff00ff')
  await page.getByLabel('当前窗口').selectOption(mask.windows[1].id)
  await enter(page, '窗口宽度', 160)
  await pixels(page, [120, 300, 440], [blue, cyan, [255, 0, 255, 255]])
  const solid = await current(page)
  await page.getByLabel('背景图片来源').selectOption({ label: '窗口 2 · 双色.png' })
  const copied = await current(page)
  const { background } = copied.mask
  if (background.kind !== 'image') throw Error('预设未使用图片背景')
  expect(background.image.id).not.toBe(mask.windows[1].image.id)
  expect(background.image.assetId).toBe(mask.windows[1].image.assetId)
  expect(copied.mask.backgroundFrame).toEqual(mask.backgroundFrame)
  await pixels(page, [120, 300, 440], [blue, cyan, orange])
  await button(page, second).click()
  await enter(page, '图片不透明度', 0)
  const hidden = await current(page)
  expect(hidden.mask.background).toEqual(background)
  expect(hidden.mask.windows[0]).toEqual(mask.windows[0])
  await pixels(page, [120, 300, 440], [blue, orange, orange])
  await page.keyboard.press('Control+z')
  expect(await current(page)).toEqual(copied)
  await page.keyboard.press('Control+z')
  expect(await current(page)).toEqual(solid)
  await button(page, '窗口').click()
  await button(page, '透明').click()
  expect((await current(page)).mask.background).toEqual({ kind: 'transparent' })
  await button(page, '退出编辑').click()
  await expect(button(page, '编辑预设')).toBeVisible()
  await page.keyboard.press('Control+z')
  expect(await current(page)).toEqual(solid)
})

test('窄窗折叠、锁定及隐藏限制子图入口，切换子图后属性和微移各自独立', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await page.getByRole('button', { name: /^折叠多图预设/ }).click()
  await expect(button(page, second)).toHaveCount(0)
  await page.getByRole('button', { name: /^展开多图预设/ }).click()
  for (const [block, restore] of [
    ['锁定图层', '解锁图层'],
    ['隐藏图层', '显示图层'],
  ]) {
    await button(page, block).click()
    await expect(button(page, first)).toBeDisabled()
    await expect(button(page, second)).toBeDisabled()
    await button(page, restore).click()
  }
  const initial = await current(page)
  await button(page, first).click()
  await enter(page, '曝光', 75)
  await button(page, second).click()
  await expect(page.getByLabel('曝光', { exact: true })).toHaveValue('0')
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(page.getByLabel('图片水平偏移')).toHaveValue('-10')
  await button(page, first).click()
  await expect(page.getByLabel('图片水平偏移')).toHaveValue('0')
  await expect(page.getByLabel('曝光', { exact: true })).toHaveValue('75')
  await page.keyboard.press('Control+z')
  expect((await current(page)).mask.windows[1]).toEqual(initial.mask.windows[1])
  await page.keyboard.press('Control+z')
  expect(await current(page)).toEqual(initial)
})
