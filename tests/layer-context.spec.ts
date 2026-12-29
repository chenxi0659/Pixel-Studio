import { expect, test, type Locator, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { assetContentId } from '../src/assets/fileInfo'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, Redaction } from '../src/model'
import { packProject, type ProjectSnapshot } from '../src/project/pack'
import { createTextLayer } from '../src/text'
import { openArchive } from './budget-project'
import { button, download, field, number } from './png-helpers'

const width = 640
const height = 360
const row = (page: Page, id: string) => page.locator(`[data-layer="${id}"]`)
const name = (page: Page, id: string) => row(page, id).locator('.ps-name')
const headers = (page: Page) => page.locator('[data-group] .ps-group-name')
const children = (page: Page, source: string) =>
  page.locator(`[data-source-id="${source}"][data-redaction]`)
const child = (page: Page, source: string, id: string) =>
  page.locator(`[data-source-id="${source}"][data-redaction="${id}"]`)
const menu = (page: Page) => page.getByRole('menu', { name: '图层操作', exact: true })
const item = (page: Page, label: string) => page.getByRole('menuitem', { name: label, exact: true })

function marker(id: string, x: number, groupId?: string): Layer {
  return { ...makeMarker(defaultMarker, x, { x, y: height / 2 }), id, groupId, name: '同名' }
}

async function open(page: Page, layers: Layer[], files: ProjectSnapshot['files'] = []) {
  const bytes = await packProject({ project: { version: 2, width, height, layers }, files })
  await openArchive(page, bytes, layers.length)
}

async function openPhotos(page: Page, locked = false) {
  const image = new PNG({ width: 128, height: 128 })
  image.data.fill(255)
  const file = new File([Uint8Array.from(PNG.sync.write(image))], '图片.png', { type: 'image/png' })
  const assetId = await assetContentId(await file.arrayBuffer())
  const region = (id: string, color: string): Redaction => ({
    id,
    color,
    kind: 'rect',
    rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    effect: 'solid',
    strength: 16,
    brushSize: 40,
  })
  // 两张图使用同一原件、相同局部 ID，三层纯色完全重叠。
  const photo: Layer = {
    id: 'a',
    name: '同名',
    assetId,
    visible: true,
    opacity: 1,
    rotation: 0,
    x: 160,
    y: height / 2,
    width: 128,
    height: 128,
    redactions: [region('low', '#112233'), region('mid', '#445566'), region('high', '#778899')],
  }
  const other = structuredClone(photo)
  other.id = 'b'
  other.x = 480
  if (locked) {
    photo.redactions![1].layerState = { locked: true }
    other.locked = true
  }
  await open(page, [photo, other], [{ id: assetId, file }])
}

async function point(page: Page, x: number, y = height / 2) {
  const board = await page.locator('.ps-board-overlay').boundingBox()
  if (!board) throw Error('未找到画板')
  return { x: board.x + (board.width * x) / width, y: board.y + (board.height * y) / height }
}

async function rightAt(page: Page, x: number) {
  const p = await point(page, x)
  await page.mouse.click(p.x, p.y, { button: 'right' })
}

async function context(page: Page, target: Locator | number) {
  if (typeof target === 'number') await rightAt(page, target)
  else await target.click({ button: 'right' })
  await expect(menu(page)).toBeVisible()
}

async function choose(page: Page, label: string) {
  await item(page, label).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}

async function dismiss(page: Page) {
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
}

async function order(page: Page, ids: string[], active = false) {
  const rows = page.locator(active ? '[data-layer][data-active=true]' : '[data-layer]')
  await expect
    .poll(() => rows.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-layer'))))
    .toEqual(ids)
}

async function clean(page: Page) {
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await expect(page.locator('header').getByText('未保存', { exact: true })).toHaveCount(0)
}

async function undo(page: Page) {
  await page.keyboard.press('Control+z')
  await clean(page)
  await expect(button(page, '重做 (Ctrl+Y)')).toBeEnabled()
}

// 断言原生菜单未被 preventDefault，同时避免让系统菜单接管后续键盘事件。
async function nativeContext(page: Page, control: Locator) {
  const allowed = await control.evaluate((el) =>
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })),
  )
  expect(allowed).toBe(true)
  await expect(menu(page)).toHaveCount(0)
}

test('2G 右键已选成员保留多选，列表复制、画布删除各一步，框内未选层独立命中', async ({ page }) => {
  await open(page, [marker('a', 120), marker('b', 320), marker('c', 520)])
  await name(page, 'a').click()
  await name(page, 'c').click({ modifiers: ['Control'] })
  await context(page, name(page, 'a'))
  await choose(page, '复制图层')
  await expect(page.locator('[data-layer]')).toHaveCount(5)
  await expect(page.locator('[data-layer][data-active=true] .ps-marker-dot')).toHaveText([
    '520',
    '120',
  ])
  await undo(page)
  await order(page, ['c', 'a'], true)

  await rightAt(page, 220)
  await expect(menu(page)).toHaveCount(0)
  await context(page, 120)
  await choose(page, '删除图层')
  await order(page, ['b'])
  await order(page, ['b'], true)
  await undo(page)
  await order(page, ['c', 'a'], true)
  await context(page, 320)
  await choose(page, '删除图层')
  await order(page, ['c', 'a'])
  await undo(page)
  await order(page, ['b'], true)
})

test('2G 画布组合后可从组标题解组，撤销逐次恢复整组和原多选', async ({ page }) => {
  await open(page, [marker('a', 160), marker('b', 480)])
  await page.keyboard.press('Control+a')
  await context(page, 160)
  await expect(item(page, '解组')).toBeDisabled()
  await choose(page, '组合')
  await expect(page.locator('[data-layer][data-member=true]')).toHaveCount(2)
  await context(page, headers(page))
  await expect(item(page, '组合')).toBeDisabled()
  await choose(page, '解组')
  await expect(headers(page)).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(headers(page)).toHaveCount(1)
  await undo(page)
  await expect(headers(page)).toHaveCount(0)
  await order(page, ['b', 'a'], true)
})

test('2G 交错组与同 ID 独立层分开计数，两单元可对齐，三单元才可等间距', async ({ page }) => {
  await open(page, [
    marker('a', 80, 'g'),
    marker('g', 240),
    marker('b', 160, 'g'),
    marker('c', 560),
  ])
  await name(page, 'a').click()
  await name(page, 'g').click({ modifiers: ['Control'] })
  await context(page, 160)
  await item(page, '对齐与分布').hover()
  await expect(item(page, '水平等间距')).toBeDisabled()
  await expect(item(page, '垂直等间距')).toBeDisabled()
  await choose(page, '左对齐')
  await name(page, 'g').click()
  await expect(field(page, '位置 X')).toHaveValue('80')
  await undo(page)
  await name(page, 'c').click({ modifiers: ['Control'] })
  await context(page, name(page, 'g'))
  await item(page, '对齐与分布').hover()
  await choose(page, '水平等间距')
  await name(page, 'g').click()
  // 整组右边界 192，最右单层左边界 528，中间图层中心应在 360。
  await expect(field(page, '位置 X')).toHaveValue('360')
  await undo(page)
  await order(page, ['c', 'b', 'g', 'a'], true)
})

test('2G 多选触及两端仍可置顶置底收拢空隙，保持组内和选中层的真实顺序', async ({ page }) => {
  await open(page, [
    marker('low', 80, 'g'),
    marker('g', 240),
    marker('high', 400, 'g'),
    marker('top', 560),
  ])
  await name(page, 'top').click()
  await headers(page)
    .last()
    .click({ modifiers: ['Control'] })
  for (const [command, expected] of [
    ['置顶', ['top', 'high', 'low', 'g']],
    ['置底', ['g', 'top', 'high', 'low']],
  ] as const) {
    await context(page, headers(page).first())
    await expect(item(page, '上移一层')).toBeDisabled()
    await expect(item(page, '下移一层')).toBeDisabled()
    await choose(page, command)
    await order(page, [...expected])
    await context(page, 80)
    await expect(item(page, command)).toBeDisabled()
    await dismiss(page)
    await undo(page)
    await order(page, ['top', 'high', 'g', 'low'])
    await order(page, ['top', 'high', 'low'], true)
  }
})

test('2G 折叠分段标题按段首进入，成员属性独立，右键标题恢复整组，上下移按组执行', async ({
  page,
}) => {
  await open(page, [
    marker('a', 80),
    marker('low', 180, 'g'),
    marker('g', 300),
    marker('high', 420, 'g'),
    marker('b', 560),
  ])
  await page.locator('[data-group] button[aria-expanded]').first().click()
  await context(page, headers(page).last())
  await choose(page, '进入组内编辑')
  await order(page, ['low'], true)
  await number(page, '位置 X', 200)
  await context(page, headers(page).last())
  await dismiss(page)
  await order(page, ['high', 'low'], true)
  await context(page, 420)
  await choose(page, '进入组内编辑')
  await expect(field(page, '位置 X')).toHaveValue('420')
  await button(page, '返回整组').click()
  await order(page, ['high', 'low'], true)
  await undo(page)
  await expect(field(page, '位置 X')).toHaveValue('180')

  await context(page, name(page, 'low'))
  await choose(page, '上移一层')
  await order(page, ['high', 'low', 'b', 'g', 'a'])
  await undo(page)
  await context(page, 180)
  await choose(page, '下移一层')
  await order(page, ['b', 'g', 'a', 'high', 'low'])
  await undo(page)
})

test('2G 组内非文字成员的控制柄先恢复整组，单选编辑时删除也删除整组', async ({ page }) => {
  await open(page, [marker('a', 160, 'g'), marker('b', 480, 'g')])
  await context(page, name(page, 'a'))
  await choose(page, '进入组内编辑')
  await order(page, ['a'], true)
  const corner = await point(page, 160 - 32, height / 2 - 32)
  await page.mouse.click(corner.x, corner.y)
  await order(page, ['b', 'a'], true)
  await clean(page)
  await context(page, 480)
  await choose(page, '进入组内编辑')
  await order(page, ['b'], true)
  await context(page, name(page, 'b'))
  await choose(page, '删除图层')
  await order(page, [])
  await undo(page)
  await order(page, ['b'], true)
  await expect(button(page, '返回整组')).toBeVisible()
})

test('2G 小窗切换平移仍显示组内提示，收起面板后右键说明整组操作范围', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await open(page, [marker('a', 160, 'g'), marker('b', 480, 'g')])
  await context(page, name(page, 'a'))
  await choose(page, '进入组内编辑')
  await page.keyboard.press('h')
  await expect(button(page, '返回整组')).toBeVisible()
  await page.keyboard.press('v')
  await button(page, '收起右侧面板').click()
  await context(page, 160)
  await expect(menu(page).getByText('复制和删除将作用于整组（2 层）')).toBeVisible()
  await page.keyboard.press('End')
  await expect(item(page, '删除图层')).toBeFocused()
  await expect(item(page, '删除图层')).toBeInViewport({ ratio: 1 })
  await dismiss(page)
  await button(page, '展开右侧面板').click()
  await order(page, ['a'], true)
  await clean(page)
})

test('2G 收起右侧面板后从画布进入组内文字，焦点和全选保留给输入框', async ({ page }) => {
  const text = { ...createTextLayer(1, 320, height / 2), id: 'text', groupId: 'g' }
  await open(page, [text, marker('other', 560, 'g')])
  await button(page, '收起右侧面板').click()
  await context(page, 320)
  await choose(page, '进入组内编辑')
  const input = field(page, '文字内容')
  await expect(input).toBeFocused()
  await page.keyboard.insertText('已替换')
  await expect(input).toHaveValue('已替换')
  await nativeContext(page, input)
  await nativeContext(page, field(page, '字体'))
  await button(page, '返回整组').click()
  await order(page, ['other', 'text'], true)
  await undo(page)
  await expect(input).toHaveValue(text.text.content)
})

test('2G 列表右键取消后名称重新聚焦，菜单和重命名输入均不触发画布快捷键', async ({ page }) => {
  await open(page, [marker('a', 160), marker('b', 480)])
  const origin = name(page, 'a')
  await name(page, 'b').click()
  await context(page, origin)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Delete')
  await dismiss(page)
  await expect(origin).toBeFocused()
  await order(page, ['a'], true)
  await page.keyboard.press('F2')
  const rename = field(page, '图层名称')
  await expect(rename).toBeFocused()
  await nativeContext(page, rename)
  await rename.press('Delete')
  await rename.press('Escape')
  await expect(origin.locator('span')).toHaveText('同名')
  await order(page, ['b', 'a'])
  await clean(page)
})

test('2G 数值框的原生右键不提交，右键画布先提交位置再命中新位置', async ({ page }) => {
  await open(page, [marker('a', 120), marker('b', 520)])
  await name(page, 'a').click()
  const x = field(page, '位置 X')
  await x.fill('320')
  await nativeContext(page, x)
  await expect(x).toBeFocused()
  await clean(page)
  await context(page, 320)
  await choose(page, '删除图层')
  await order(page, ['b'])
  await page.keyboard.press('Control+z')
  await expect(x).toHaveValue('320')
  await undo(page)
  await expect(x).toHaveValue('120')
})

test('2G 画布与列表拖动期间，另一指针不能在另一处开启菜单或换选', async ({ page }) => {
  await open(page, [marker('a', 120), marker('b', 520)])
  await name(page, 'a').click()
  const from = await point(page, 120)
  const to = await point(page, 520)
  const grip = row(page, 'a').getByRole('button', { name: '拖动排序' })
  const secondary = { button: 2, buttons: 2, pointerId: 17, pointerType: 'pen' }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 25, from.y, { steps: 3 })
  await name(page, 'b').dispatchEvent('contextmenu', secondary)
  await expect(menu(page)).toHaveCount(0)
  await order(page, ['a'], true)
  await page.mouse.up()
  await undo(page)
  await grip.hover()
  await page.mouse.down()
  for (const id of ['a', 'b']) {
    await name(page, id).dispatchEvent('contextmenu', secondary)
    await expect(menu(page)).toHaveCount(0)
    await order(page, ['a'], true)
  }
  await page.locator('canvas.upper-canvas').dispatchEvent('contextmenu', {
    ...secondary,
    clientX: to.x,
    clientY: to.y,
  })
  await expect(menu(page)).toHaveCount(0)
  await order(page, ['a'], true)
  await page.mouse.up()
  await context(page, 520)
  await dismiss(page)
  await order(page, ['b'], true)
  await clean(page)
})

test('2G 列表拖动时左右键交叠取消排序，松开后可以再次右键', async ({ page }) => {
  await open(page, [marker('a', 120), marker('b', 520)])
  await row(page, 'a').locator('.ps-grip').hover()
  await page.mouse.down()
  const top = await name(page, 'b').boundingBox()
  if (!top) throw Error('没有排序目标')
  await page.mouse.move(top.x + 8, top.y + 4, { steps: 3 })
  await expect(row(page, 'b')).toHaveAttribute('data-drop', 'above')
  await page.mouse.down({ button: 'right' })
  await page.mouse.up()
  await page.mouse.up({ button: 'right' })
  await expect(menu(page)).toHaveCount(0)
  await order(page, ['b', 'a'])
  await clean(page)
  await context(page, name(page, 'b'))
  await dismiss(page)
})

test('2G 框选中按 Esc 取消后松手再按 Delete 保留所有图层', async ({ page }) => {
  await open(page, [marker('a', 120), marker('b', 520)])
  const start = await point(page, 50, 100)
  const end = await point(page, 200, 260)
  for (const cancel of [true, false]) {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 5 })
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
    if (cancel) await page.keyboard.press('Delete')
    await order(page, ['b', 'a'])
    await order(page, cancel ? [] : ['a'], true)
    await clean(page)
  }
})

test('2G 输入直径后直接拖动，拖动和数值可分别撤销', async ({ page }) => {
  await open(page, [marker('a', 120)])
  await name(page, 'a').click()
  const diameter = field(page, '标记直径')
  const before = await diameter.inputValue()
  await diameter.fill('100')
  const a = await point(page, 120)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(a.x + 55, a.y, { steps: 5 })
  await page.mouse.up()
  const x = field(page, '位置 X')
  expect(Number(await x.inputValue())).toBeGreaterThan(140)
  await page.keyboard.press('Control+z')
  await expect(x).toHaveValue('120')
  await expect(diameter).toHaveValue('100')
  await undo(page)
  await expect(diameter).toHaveValue(before)
})

test('2G 释放事件被截断后原地再次拖动，两次移动各自提交', async ({ page }) => {
  await open(page, [marker('a', 120)])
  const a = await point(page, 120)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(a.x + 50, a.y, { steps: 4 })
  await page.locator('canvas.upper-canvas').evaluate((el) => {
    el.addEventListener('pointerup', (e) => e.stopPropagation(), { once: true })
  })
  await page.mouse.up()
  const x = field(page, '位置 X')
  const first = Number(await x.inputValue())
  await page.mouse.down()
  await page.mouse.move(a.x + 100, a.y, { steps: 4 })
  await page.mouse.up()
  expect(first).toBeGreaterThan(140)
  expect(Number(await x.inputValue())).toBeGreaterThan(first + 20)
  await page.keyboard.press('Control+z')
  await expect(x).toHaveValue(String(first))
  await undo(page)
  await expect(x).toHaveValue('120')
})

test('2G 编辑菜单按右键划过删除无效，键盘仍可执行复制', async ({ page }) => {
  await open(page, [marker('a', 120)])
  await name(page, 'a').click()
  const edit = button(page, '编辑')
  const duplicate = page.getByRole('menuitem', { name: /^复制图层/ })
  await edit.click()
  await duplicate.hover()
  await page.mouse.down({ button: 'right' })
  await page.getByRole('menuitem', { name: /^删除图层/ }).hover()
  await page.mouse.up({ button: 'right' })
  await expect(row(page, 'a')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await clean(page)
  for (const key of ['Enter', 'Space']) {
    await edit.click()
    await duplicate.focus()
    await page.keyboard.press(key)
    await expect(page.locator('[data-layer]')).toHaveCount(2)
    await undo(page)
  }
})

test('2G 菜单中按住右键划过删除再释放不会执行命令', async ({ page }) => {
  await open(page, [marker('a', 120), marker('b', 520)])
  await context(page, name(page, 'a'))
  await item(page, '复制样式').hover()
  await page.mouse.down({ button: 'right' })
  await item(page, '删除图层').hover()
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await dismiss(page)
  await clean(page)
})

for (const command of ['复制样式', '对齐与分布']) {
  test(`2G 从${command}按 Esc 后可直接按 F2 重命名`, async ({ page }) => {
    await open(page, [marker('a', 120)])
    const origin = name(page, 'a')
    await context(page, origin)
    if (command === '复制样式') {
      await choose(page, command)
      await expect(page.getByRole('dialog')).toBeVisible()
    } else {
      await item(page, command).focus()
      await page.keyboard.press('ArrowRight')
      await expect(item(page, '左对齐')).toBeFocused()
    }
    await dismiss(page)
    await expect(origin).toBeFocused()
    await page.keyboard.press('F2')
    await expect(field(page, '图层名称')).toBeFocused()
    await clean(page)
  })
}

for (const end of ['左右键交叠', '指针取消', '失焦', '副指针右键']) {
  test(`2G 拖动遇到${end}后，空手移动再点其他层不会带走原图层`, async ({ page }) => {
    await open(page, [marker('a', 120), marker('b', 520)])
    const a = await point(page, 120)
    const b = await point(page, 520)
    const canvas = page.locator('canvas.upper-canvas')
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(a.x + 30, a.y, { steps: 3 })
    if (end === '左右键交叠') {
      await page.mouse.down({ button: 'right' })
      await page.mouse.up()
      await page.mouse.up({ button: 'right' })
    } else {
      if (end === '失焦') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      else if (end === '指针取消')
        await canvas.dispatchEvent('pointercancel', { pointerId: 1, isPrimary: true })
      else {
        const pen = {
          pointerType: 'pen',
          pointerId: 17,
          isPrimary: true,
          button: 2,
          clientX: b.x,
          clientY: b.y,
        }
        await canvas.dispatchEvent('pointerdown', { ...pen, buttons: 2 })
        await canvas.dispatchEvent('pointermove', { ...pen, buttons: 2 })
        await canvas.dispatchEvent('pointerup', pen)
        await page.mouse.move(a.x + 50, a.y)
      }
      await page.mouse.up()
    }
    await expect(menu(page)).toHaveCount(0)
    await page.mouse.move(b.x, b.y, { steps: 4 })
    await page.mouse.click(b.x, b.y)
    await order(page, ['b'], true)
    await name(page, 'a').click()
    const x = Number(await field(page, '位置 X').inputValue())
    if (end === '副指针右键') {
      expect(x).toBeGreaterThan(130)
      expect(x).toBeLessThan(220)
      await undo(page)
    } else {
      expect(x).toBe(120)
      await clean(page)
    }
    await context(page, 120)
    await dismiss(page)
  })
}

test('2G 锁定层挡住下层命中，含锁定或隐藏成员的组禁止进入，混选禁止批删', async ({ page }) => {
  await open(page, [
    marker('under', 120),
    { ...marker('lock', 120, 'g'), locked: true },
    marker('other', 240, 'g'),
    { ...marker('hidden', 400, 'h'), visible: false },
    marker('visible', 520, 'h'),
  ])
  await name(page, 'under').click()
  for (const x of [120, 240, 520]) {
    await rightAt(page, x)
    await expect(menu(page)).toHaveCount(0)
  }
  await name(page, 'other').click({ modifiers: ['Control'] })
  await context(page, name(page, 'under'))
  for (const label of ['组合', '解组', '对齐与分布', '置顶', '复制图层', '删除图层'])
    await expect(item(page, label)).toBeDisabled()
  await dismiss(page)
  for (const id of ['other', 'visible']) {
    await context(page, name(page, id))
    await expect(item(page, '进入组内编辑')).toBeDisabled()
    await dismiss(page)
  }
  await clean(page)
})

test('2G 重叠打码优先已选子层，置顶置底只改变同一来源顺序和遮挡像素', async ({ page }) => {
  await openPhotos(page)
  const low = child(page, 'a', 'low')
  await low.locator('.ps-name').click()
  await context(page, 160)
  await expect(menu(page).getByRole('menuitem')).toHaveCount(6)
  await expect(item(page, '下移一层')).toBeDisabled()
  await expect(item(page, '置底')).toBeDisabled()
  await choose(page, '置顶')
  await expect(children(page, 'a').first()).toHaveAttribute('data-redaction', 'low')
  await expect(low).toHaveAttribute('data-active', 'true')
  await expect(children(page, 'b').first()).toHaveAttribute('data-redaction', 'high')
  const png = await download(page, width, height, () => page.keyboard.press('Control+e'))
  expect(png.at(160, 180)).toEqual([17, 34, 51, 255])
  expect(png.at(480, 180)).toEqual([119, 136, 153, 255])
  await undo(page)
  await expect(children(page, 'a').last()).toHaveAttribute('data-redaction', 'low')
  await context(page, child(page, 'b', 'high').locator('.ps-name'))
  await choose(page, '置底')
  await expect(children(page, 'b').last()).toHaveAttribute('data-redaction', 'high')
  await expect(children(page, 'a').first()).toHaveAttribute('data-redaction', 'high')
  await undo(page)
})

test('2G 右键遮挡复制和删除只影响当前打码层，多选来源时按整批操作', async ({ page }) => {
  await openPhotos(page)
  await context(page, 480)
  await choose(page, '复制图层')
  await expect(children(page, 'a')).toHaveCount(3)
  await expect(children(page, 'b')).toHaveCount(4)
  await order(page, ['b', 'a'])
  const copy = page.locator('[data-source-id=b][data-active=true]')
  await expect(copy).not.toHaveAttribute('data-redaction', /^(low|mid|high)$/)
  await context(page, copy.locator('.ps-name'))
  await choose(page, '删除图层')
  await expect(children(page, 'b')).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(children(page, 'b')).toHaveCount(4)
  await undo(page)
  await expect(child(page, 'b', 'high')).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Control+a')
  await context(page, 160)
  await choose(page, '删除图层')
  await order(page, [])
  await undo(page)
  await order(page, ['b', 'a'], true)
})

test('2G 来源锁和子层锁均禁用打码层操作，含锁定遮挡的来源禁止删除', async ({ page }) => {
  await openPhotos(page, true)
  for (const source of ['a', 'b']) {
    await context(page, child(page, source, 'mid').locator('.ps-name'))
    await expect(menu(page).getByRole('menuitem')).toHaveCount(6)
    for (const label of ['置顶', '置底', '上移一层', '下移一层', '复制图层', '删除图层'])
      await expect(item(page, label)).toBeDisabled()
    await dismiss(page)
  }
  await context(page, name(page, 'a'))
  await expect(item(page, '复制图层')).toBeEnabled()
  await expect(item(page, '删除图层')).toBeDisabled()
  await dismiss(page)
  await clean(page)
})

test('2G 裁剪、打码和取色模式右键不切换目标也不打开菜单', async ({ page }) => {
  await openPhotos(page)
  await name(page, 'a').click()
  for (const key of ['c', 'r', 'i']) {
    await page.keyboard.press(key)
    if (key === 'c') await expect(button(page, '应用裁剪')).toBeVisible()
    if (key === 'r') await expect(button(page, '新增区域')).toBeVisible()
    if (key === 'i') await expect(field(page, '已取颜色')).toBeVisible()
    await rightAt(page, 480)
    await expect(menu(page)).toHaveCount(0)
    if (key !== 'c') {
      await name(page, 'b').click({ button: 'right' })
      await expect(menu(page)).toHaveCount(0)
    }
    await order(page, ['a'], true)
    await page.keyboard.press('Escape')
    await expect(field(page, '图片宽度')).toBeVisible()
  }
  await clean(page)
})
