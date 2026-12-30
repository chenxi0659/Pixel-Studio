import { readFile } from 'node:fs/promises'
import { expect, test, type JSHandle, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

// Independent Edge regression coverage for task-7 review findings:
// (a) text shadow CTM scaling at fit / intermediate / 100% zoom,
// (b) group-wide commands after double-click inline editing.
// (c) whole-group canvas drag after inline editing a single member,
// (d) group-aware layer-panel up/down boundary checks after inline editing.
test.describe.configure({ timeout: 60_000 })

type Box = { left: number; top: number; right: number; bottom: number; count: number }
type Shot = { width: number; height: number; data: Buffer }
type View = { zoom: number; x: number; y: number }
type LayerSnap = {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  visible: boolean
  groupId: string | null
  text: string | null
}
type EditorSnap = {
  selectedIds: string[]
  textFocus: { id: string; seq: number } | null
  view: View
  canUndo: boolean
  focusedLabel: string | null
  layers: LayerSnap[]
}
type ClipboardResult = { prevented: boolean; text: string; format: string }

function makeShot(png: { width: number; height: number; data: Buffer }): Shot {
  return { width: png.width, height: png.height, data: png.data }
}

async function previewShot(page: Page): Promise<Shot> {
  const dataUrl = await page
    .locator('.lower-canvas')
    .evaluate((node) => (node as HTMLCanvasElement).toDataURL('image/png'))
  const marker = 'base64,'
  const at = dataUrl.indexOf(marker)
  if (at < 0) throw new Error('预览画布没有 PNG 数据')
  return makeShot(PNG.sync.read(Buffer.from(dataUrl.slice(at + marker.length), 'base64')))
}

async function exportShot(page: Page): Promise<Shot> {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const download = await next
  const path = await download.path()
  if (!path) throw new Error('导出文件路径不可用')
  const shot = makeShot(PNG.sync.read(await readFile(path)))
  await expect(page.locator('.operation')).toHaveCount(0)
  return shot
}

async function editorState(page: Page): Promise<EditorSnap> {
  return page.evaluate(async () => {
    // After Vite HMR the app imports store.ts?t=... . Importing the bare path
    // would instantiate a second Zustand store with an empty project.
    const storePath = performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name))
      .filter((url) => url.origin === location.origin && url.pathname === '/src/core/store.ts')
      .at(-1)?.href
    if (!storePath) throw new Error('未找到编辑器实际加载的状态模块')
    const { useEditor } = (await import(storePath)) as typeof import('../src/core/store')
    const state = useEditor.getState()
    return {
      selectedIds: [...state.selectedIds],
      textFocus: state.textFocus ? { id: state.textFocus.id, seq: state.textFocus.seq } : null,
      view: { zoom: state.view.zoom, x: state.view.x, y: state.view.y },
      canUndo: state.canUndo,
      focusedLabel: document.activeElement?.getAttribute('aria-label') ?? null,
      layers: state.project.layers.map((layer) => ({
        id: layer.id,
        name: layer.name,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        rotation: layer.rotation,
        visible: layer.visible,
        groupId: layer.groupId ?? null,
        text: layer.text?.content ?? null,
      })),
    }
  })
}

function layerOf(state: EditorSnap, id: string): LayerSnap {
  const layer = state.layers.find((entry) => entry.id === id)
  if (!layer) throw new Error(`未找到图层 ${id}`)
  return layer
}

async function gotoReady(page: Page): Promise<void> {
  await page.goto('/')
  await enterEditor(page)
  await expect(page.getByRole('button', { name: '添加文字 (T)' })).toBeVisible()
  await expect(page.locator('[data-layer]')).toHaveCount(0)
}

async function addTextByButton(page: Page): Promise<void> {
  await page.getByRole('button', { name: '添加文字 (T)' }).click()
  await page.locator('.upper-canvas').click()
  await expect(page.getByLabel('文字内容')).toBeFocused()
}

async function blurTextPanel(page: Page): Promise<void> {
  await page.getByRole('heading', { name: '文字属性' }).click()
  await page.waitForTimeout(60)
}

async function setNumber(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByLabel(label)
  await field.fill(value)
  await field.press('Enter')
  await expect(field).toHaveValue(value)
}

async function setColor(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByLabel(label)
  await field.fill(value)
  await expect(field).toHaveValue(value)
}

async function actualPixels(page: Page): Promise<void> {
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
}

async function canvasCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw new Error('画布不可见')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function groupMemberMarks(page: Page): Promise<number> {
  return page.locator('[data-layer] [aria-label="组合成员"]').count()
}

async function addPositionedText(
  page: Page,
  content: string,
  x: string,
  y: string,
): Promise<string> {
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill(content)
  await blurTextPanel(page)
  await setNumber(page, '位置 X', x)
  await setNumber(page, '位置 Y', y)
  await blurTextPanel(page)
  const state = await editorState(page)
  const layer = state.layers.find((entry) => entry.text === content)
  if (!layer) throw new Error(`未找到文字层 ${content}`)
  return layer.id
}

async function dblclickLayer(page: Page, layer: Pick<LayerSnap, 'x' | 'y'>): Promise<void> {
  const centre = await canvasCentre(page)
  // At 100% zoom the canvas centre maps to project point (960, 540).
  await page.mouse.dblclick(centre.x + layer.x - 960, centre.y + layer.y - 540)
  await expect(page.getByLabel('文字内容')).toBeFocused()
}

function redBox(shot: Shot): Box {
  let left = shot.width
  let top = shot.height
  let right = -1
  let bottom = -1
  let count = 0
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      const i = (y * shot.width + x) * 4
      const r = shot.data[i]
      const g = shot.data[i + 1]
      const b = shot.data[i + 2]
      if (r > 150 && r > g * 1.8 && r > b * 1.8) {
        count += 1
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
  }
  return { left, top, right, bottom, count }
}

async function expectShadowMatchesExport(page: Page): Promise<void> {
  const view = (await editorState(page)).view
  const preview = redBox(await previewShot(page))
  const exported = redBox(await exportShot(page))
  expect(preview.count).toBeGreaterThan(100)
  expect(exported.count).toBeGreaterThan(1000)

  const expected = {
    left: exported.left * view.zoom + view.x,
    top: exported.top * view.zoom + view.y,
    right: exported.right * view.zoom + view.x,
    bottom: exported.bottom * view.zoom + view.y,
  }
  expect(Math.abs(preview.left - expected.left), '阴影左缘').toBeLessThanOrEqual(3)
  expect(Math.abs(preview.top - expected.top), '阴影上缘').toBeLessThanOrEqual(3)
  expect(Math.abs(preview.right - expected.right), '阴影右缘').toBeLessThanOrEqual(3)
  expect(Math.abs(preview.bottom - expected.bottom), '阴影下缘').toBeLessThanOrEqual(3)

  const previewWidth = preview.right - preview.left + 1
  const previewHeight = preview.bottom - preview.top + 1
  const expectedWidth = (exported.right - exported.left + 1) * view.zoom
  const expectedHeight = (exported.bottom - exported.top + 1) * view.zoom
  expect(Math.abs(previewWidth - expectedWidth), '阴影宽度').toBeLessThanOrEqual(3)
  expect(Math.abs(previewHeight - expectedHeight), '阴影高度').toBeLessThanOrEqual(3)

  const previewCenterX = (preview.left + preview.right) / 2
  const previewCenterY = (preview.top + preview.bottom) / 2
  const expectedCenterX = ((exported.left + exported.right) / 2) * view.zoom + view.x
  const expectedCenterY = ((exported.top + exported.bottom) / 2) * view.zoom + view.y
  expect(Math.abs(previewCenterX - expectedCenterX), '阴影中心 X').toBeLessThanOrEqual(3)
  expect(Math.abs(previewCenterY - expectedCenterY), '阴影中心 Y').toBeLessThanOrEqual(3)
}

async function dispatchClipboard(
  data: JSHandle<DataTransfer>,
  type: 'copy' | 'cut' | 'paste',
): Promise<ClipboardResult> {
  return data.evaluate((transfer, eventType) => {
    // Synthetic only: an in-memory DataTransfer + ClipboardEvent. Never
    // navigator.clipboard and never the system clipboard.
    const event = new ClipboardEvent(eventType, {
      clipboardData: transfer,
      bubbles: true,
      cancelable: true,
    })
    document.body.dispatchEvent(event)
    return {
      prevented: event.defaultPrevented,
      text: transfer.getData('text/plain'),
      format: transfer.getData('application/x-pixel-studio-layers'),
    }
  }, type)
}

test('阴影在适应窗口、75% 和 100% 缩放的预览位置大小与导出映射一致', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('M')
  await setNumber(page, '字号', '96')
  await page.getByLabel('文字阴影').check()
  await setColor(page, '阴影颜色', '#ff0000')
  await setNumber(page, '阴影模糊', '0')
  await setNumber(page, '阴影水平偏移', '40')
  await setNumber(page, '阴影垂直偏移', '40')

  await page.getByRole('button', { name: '适应窗口 (0)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText('47.1%')
  await page.waitForTimeout(120)
  expect((await editorState(page)).view.zoom).toBeCloseTo(0.4708333333333333, 6)
  // Pre-fix baseline (same session): preview red box was left 530/top 394 vs
  // mapped 508.94/372.23 (+21.1/+21.8 CSS px), so this <=3px assertion failed.
  await expectShadowMatchesExport(page)

  await page.getByRole('button', { name: '缩放比例' }).click()
  const zoom75 = page.getByRole('menuitem', { name: '75%', exact: true })
  await expect(zoom75).toBeVisible()
  await zoom75.click()
  await expect(page.getByLabel('缩放比例')).toHaveText('75%')
  await page.waitForTimeout(120)
  expect((await editorState(page)).view.zoom).toBeCloseTo(0.75, 6)
  await expectShadowMatchesExport(page)

  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
  await page.waitForTimeout(120)
  expect((await editorState(page)).view.zoom).toBe(1)
  await expectShadowMatchesExport(page)
})

test('组内双击编辑后 ArrowRight 移动整组，Ctrl+D 复制整组且撤销恢复', async ({ page }) => {
  await gotoReady(page)
  const firstId = await addPositionedText(page, '组内文字一', '700', '420')
  const secondId = await addPositionedText(page, '组内文字二', '1220', '650')
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.filter((l) => l.groupId).length)
    .toBe(2)

  let state = await editorState(page)
  const groupId = state.layers[0].groupId
  expect(groupId).not.toBeNull()
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  expect(new Set(state.selectedIds)).toEqual(new Set([firstId, secondId]))
  expect(layerOf(state, firstId).x).toBe(700)
  expect(layerOf(state, firstId).y).toBe(420)
  expect(layerOf(state, secondId).x).toBe(1220)
  expect(layerOf(state, secondId).y).toBe(650)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(2)
  expect(await groupMemberMarks(page)).toBe(2)

  await actualPixels(page)
  await dblclickLayer(page, layerOf(state, firstId))
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字一')
  state = await editorState(page)
  expect(state.selectedIds).toEqual([firstId])
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  expect(await groupMemberMarks(page)).toBe(2)

  await page.getByLabel('文字内容').fill('组内文字一改')
  await blurTextPanel(page)
  state = await editorState(page)
  expect(state.textFocus).toBeNull()
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')
  expect(state.selectedIds).toEqual([firstId])
  await expect(page.getByLabel('文字内容')).toBeVisible()
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)

  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => layerOf(await editorState(page), firstId).x).toBe(701)
  state = await editorState(page)
  expect(layerOf(state, firstId).x).toBe(701)
  expect(layerOf(state, secondId).x).toBe(1221)
  expect(layerOf(state, firstId).y).toBe(420)
  expect(layerOf(state, secondId).y).toBe(650)
  expect(state.selectedIds).toEqual([firstId])

  await page.keyboard.press('Control+d')
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(4)
  state = await editorState(page)
  const originals = state.layers.filter((layer) => layer.id === firstId || layer.id === secondId)
  const copies = state.layers.filter((layer) => layer.id !== firstId && layer.id !== secondId)
  expect(originals).toHaveLength(2)
  expect(copies).toHaveLength(2)
  expect(new Set(originals.map((layer) => layer.groupId))).toEqual(new Set([groupId]))
  expect(new Set(copies.map((layer) => layer.groupId)).size).toBe(1)
  const copyGroupId = copies[0].groupId
  expect(copyGroupId).not.toBeNull()
  expect(copyGroupId).not.toBe(groupId)
  const copyOfFirst = copies.find((layer) => layer.text === '组内文字一改')
  const copyOfSecond = copies.find((layer) => layer.text === '组内文字二')
  if (!copyOfFirst || !copyOfSecond) throw new Error('Ctrl+D 副本内容不完整')
  expect(copyOfFirst.x).toBe(725)
  expect(copyOfFirst.y).toBe(444)
  expect(copyOfSecond.x).toBe(1245)
  expect(copyOfSecond.y).toBe(674)
  expect(new Set(state.selectedIds)).toEqual(new Set([copyOfFirst.id, copyOfSecond.id]))
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(2)
  expect(await groupMemberMarks(page)).toBe(4)
  await expect(page.getByLabel('文字内容')).toHaveCount(0)
  expect(state.canUndo).toBe(true)

  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(2)
  state = await editorState(page)
  expect(new Set(state.layers.map((layer) => layer.id))).toEqual(new Set([firstId, secondId]))
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  expect(layerOf(state, firstId).x).toBe(701)
  expect(layerOf(state, secondId).x).toBe(1221)
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(state.selectedIds).toEqual([firstId])
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  expect(await groupMemberMarks(page)).toBe(2)
})

test('组内编辑 blur 后 Ctrl+Shift+G 解组成功，重组编辑后 Delete 删整组并可撤销', async ({
  page,
}) => {
  await gotoReady(page)
  const firstId = await addPositionedText(page, '组内文字一', '700', '420')
  const secondId = await addPositionedText(page, '组内文字二', '1220', '650')
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.filter((l) => l.groupId).length)
    .toBe(2)
  const originalGroupId = (await editorState(page)).layers[0].groupId
  expect(originalGroupId).not.toBeNull()

  await actualPixels(page)
  await dblclickLayer(page, { x: 700, y: 420 })
  await page.getByLabel('文字内容').fill('组内文字一改')
  await blurTextPanel(page)
  let state = await editorState(page)
  expect(state.selectedIds).toEqual([firstId])
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(await groupMemberMarks(page)).toBe(2)

  await page.keyboard.press('Control+Shift+g')
  await expect
    .poll(async () => (await editorState(page)).layers.every((layer) => layer.groupId === null))
    .toBe(true)
  state = await editorState(page)
  expect(state.layers).toHaveLength(2)
  expect(state.layers.every((layer) => layer.groupId === null)).toBe(true)
  expect(state.selectedIds).toEqual([firstId])
  expect(await groupMemberMarks(page)).toBe(0)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  await expect(page.getByLabel('文字内容')).toBeVisible()

  await page.locator(`[data-layer="${secondId}"] button.ps-name`).click()
  await expect.poll(async () => (await editorState(page)).selectedIds).toEqual([secondId])
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  await page.locator(`[data-layer="${firstId}"] button.ps-name`).click()
  await expect.poll(async () => (await editorState(page)).selectedIds).toEqual([firstId])
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)

  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.every((layer) => layer.groupId !== null))
    .toBe(true)
  state = await editorState(page)
  const regroupId = state.layers[0].groupId
  expect(regroupId).not.toBeNull()
  expect(state.layers.every((layer) => layer.groupId === regroupId)).toBe(true)
  expect(await groupMemberMarks(page)).toBe(2)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(2)

  await actualPixels(page)
  await dblclickLayer(page, { x: 700, y: 420 })
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字一改')
  await page.getByLabel('文字内容').fill('组内文字一改2')
  await blurTextPanel(page)
  state = await editorState(page)
  expect(state.selectedIds).toEqual([firstId])
  expect(layerOf(state, firstId).text).toBe('组内文字一改2')
  expect(await groupMemberMarks(page)).toBe(2)

  await page.keyboard.press('Delete')
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(0)
  state = await editorState(page)
  expect(state.layers).toEqual([])
  expect(state.selectedIds).toEqual([])
  expect(await groupMemberMarks(page)).toBe(0)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(0)
  expect(state.canUndo).toBe(true)

  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(2)
  state = await editorState(page)
  expect(state.layers).toHaveLength(2)
  expect(new Set(state.layers.map((layer) => layer.id))).toEqual(new Set([firstId, secondId]))
  expect(new Set(state.layers.map((layer) => layer.groupId))).toEqual(new Set([regroupId]))
  expect(layerOf(state, firstId).text).toBe('组内文字一改2')
  expect(layerOf(state, secondId).text).toBe('组内文字二')
  expect(await groupMemberMarks(page)).toBe(2)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
})

test('2F 双击折叠组合内的文字展开列表并聚焦输入，手工折叠不改变编辑目标', async ({ page }) => {
  await gotoReady(page)
  const first = await addPositionedText(page, '首行', '700', '420')
  await addPositionedText(page, '次行', '1220', '650')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  const fold = page.locator('[data-group] button[aria-expanded]')
  await fold.click()
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await actualPixels(page)
  await dblclickLayer(page, { x: 700, y: 420 })
  const input = page.getByLabel('文字内容')
  await expect(input).toBeFocused()
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.insertText('组内替换')
  await fold.click()
  await expect(input).toHaveValue('组内替换')
  await expect(page.locator('[data-group]')).toHaveAttribute('data-contains', 'true')
  await page.keyboard.press('Control+z')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(input).toHaveValue('首行')
  expect((await editorState(page)).selectedIds).toEqual([first])
})

test('2F 编辑组内文字后 Ctrl 点任一分段标题都选择整组', async ({ page }) => {
  await gotoReady(page)
  const low = await addPositionedText(page, '下层', '700', '420')
  await addPositionedText(page, '独立', '960', '540')
  const high = await addPositionedText(page, '上层', '1220', '650')
  await page.locator(`[data-layer="${low}"] .ps-name`).click({ modifiers: ['Control'] })
  await page.keyboard.press('Control+g')
  await actualPixels(page)
  for (const segment of [1, 0]) {
    await dblclickLayer(page, { x: 700, y: 420 })
    await expect(page.getByLabel('文字内容')).toBeFocused()
    await page
      .locator('.ps-group-name')
      .nth(segment)
      .click({ modifiers: ['Control'] })
    expect((await editorState(page)).selectedIds.sort()).toEqual([low, high].sort())
  }
})

test('1F 编辑组内低层文字后从菜单删除整组，回选两成员之间的图层并可撤销重做', async ({ page }) => {
  await gotoReady(page)
  const low = await addPositionedText(page, '低层成员', '700', '420')
  const middle = await addPositionedText(page, '中间保留', '960', '540')
  const high = await addPositionedText(page, '高层成员', '1220', '650')
  const active = page.locator('[data-layer][data-active=true]')
  await page.locator(`[data-layer="${low}"] .ps-name`).click({ modifiers: ['Control'] })
  await page.keyboard.press('Control+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(2)
  await actualPixels(page)
  await dblclickLayer(page, { x: 700, y: 420 })
  await page.getByLabel('文字内容').fill('低层已改')
  await blurTextPanel(page)
  const before = await editorState(page)
  expect(before.layers.map((layer) => layer.id)).toEqual([low, middle, high])
  expect(before.selectedIds).toEqual([low])
  expect(layerOf(before, low).groupId).toBe(layerOf(before, high).groupId)

  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await page.getByRole('menuitem', { name: /删除图层/ }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(active).toHaveAttribute('data-layer', middle)
  await expect(page.getByLabel('文字内容')).toHaveValue('中间保留')
  await page.keyboard.press('Control+z')
  await expect(active).toHaveAttribute('data-layer', low)
  await expect(page.getByLabel('文字内容')).toHaveValue('低层已改')
  expect((await editorState(page)).layers).toEqual(before.layers)
  await page.keyboard.press('Control+y')
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(active).toHaveAttribute('data-layer', middle)
})

test('1F 绘图区拦截重复 Ctrl+X，保留首次剪切和文本框的原生行为', async ({ page }) => {
  await gotoReady(page)
  await addPositionedText(page, '保留下层', '800', '460')
  await addPositionedText(page, '剪切上层', '1120', '620')
  // Untrusted keydown events only check cancellation; they cannot write to the OS clipboard.
  const cutKey = (repeat: boolean, target = page.locator('body')) =>
    target.evaluate((element, repeat) => {
      const event = new KeyboardEvent('keydown', {
        key: 'x',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
        repeat,
      })
      element.dispatchEvent(event)
      return event.defaultPrevented
    }, repeat)
  expect(await cutKey(false)).toBe(false)
  const data = await page.evaluateHandle(() => new DataTransfer())
  expect((await dispatchClipboard(data, 'cut')).prevented).toBe(true)
  await data.dispose()
  await expect(page.getByLabel('文字内容')).toHaveValue('保留下层')
  expect(await cutKey(true)).toBe(true)
  expect(await cutKey(true, page.getByLabel('文字内容'))).toBe(false)
})

test('1F 合成剪切回选下层，撤销后写入失败保留选择、重做历史和原剪切内容', async ({ page }) => {
  await gotoReady(page)
  const bottom = await addPositionedText(page, '保留下层', '800', '460')
  const top = await addPositionedText(page, '剪切上层', '1120', '620')
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  const data = await page.evaluateHandle(() => new DataTransfer())
  const select = page.getByRole('button', { name: '选择 (V)', exact: true })
  await page.keyboard.press('t')
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(2)
  await expect(page.getByRole('button', { name: '添加文字 (T)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const cut = await dispatchClipboard(data, 'cut')
  expect(cut.prevented).toBe(true)
  expect(cut.text).toMatch(/^Pixel Studio · /)
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(active).toHaveAttribute('data-layer', bottom)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
  await expect(active).toHaveAttribute('data-layer', top)

  await page.keyboard.press('i')
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(2)
  const blocked = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.setData = () => {
      throw new DOMException('模拟写入失败', 'NotAllowedError')
    }
    return transfer
  })
  expect(await dispatchClipboard(blocked, 'cut')).toEqual({ prevented: true, text: '', format: '' })
  await blocked.dispose()
  await expect(page.locator('.notice')).toContainText('无法写入剪贴板，图层已保留')
  await expect(page.getByRole('button', { name: '取色器 (I)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(rows).toHaveCount(2)
  await expect(active).toHaveAttribute('data-layer', top)
  await page.keyboard.press('Control+y')
  await expect(rows).toHaveCount(1)
  await expect(active).toHaveAttribute('data-layer', bottom)
  expect((await dispatchClipboard(data, 'paste')).prevented).toBe(true)
  await data.dispose()
  await expect(rows).toHaveCount(2)
  await expect(page.getByLabel('文字内容')).toHaveValue('剪切上层')
  await page.keyboard.press('i')
  await page.getByRole('button', { name: '删除图层 (Delete)' }).click()
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await expect(active).toHaveAttribute('data-layer', bottom)
})

test('组内编辑后合成 Ctrl+C/V 复制整组，Ctrl+X 剪切整组，均可撤销', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('组内文字一')
  await blurTextPanel(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('组内文字二')
  await blurTextPanel(page)

  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.filter((l) => l.groupId).length)
    .toBe(2)
  let state = await editorState(page)
  const firstId = state.layers.find((layer) => layer.text === '组内文字一')?.id
  const secondId = state.layers.find((layer) => layer.text === '组内文字二')?.id
  if (!firstId || !secondId) throw new Error('未找到居中叠放的两个文字层')
  const groupId = state.layers[0].groupId
  expect(groupId).not.toBeNull()
  expect(layerOf(state, firstId).x).toBe(960)
  expect(layerOf(state, firstId).y).toBe(540)
  expect(layerOf(state, secondId).x).toBe(960)
  expect(layerOf(state, secondId).y).toBe(540)

  await actualPixels(page)
  await dblclickLayer(page, { x: 960, y: 540 })
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字二')
  state = await editorState(page)
  expect(state.selectedIds).toEqual([secondId])
  await page.getByLabel('文字内容').fill('已改一')
  await blurTextPanel(page)
  state = await editorState(page)
  expect(state.selectedIds).toEqual([secondId])
  expect(layerOf(state, secondId).text).toBe('已改一')
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)

  const copyData = await page.evaluateHandle(() => new DataTransfer())
  const copied = await dispatchClipboard(copyData, 'copy')
  expect(copied.prevented).toBe(true)
  expect(copied.text).toMatch(/^Pixel Studio · /)
  expect(copied.format).toBe(copied.text)
  state = await editorState(page)
  expect(state.layers).toHaveLength(2)
  expect(state.selectedIds).toEqual([secondId])

  const pasted = await dispatchClipboard(copyData, 'paste')
  expect(pasted.prevented).toBe(true)
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(4)
  state = await editorState(page)
  const pastedLayers = state.layers.filter((layer) => layer.id !== firstId && layer.id !== secondId)
  expect(pastedLayers).toHaveLength(2)
  const pastedFirst = pastedLayers.find((layer) => layer.text === '组内文字一')
  const pastedSecond = pastedLayers.find((layer) => layer.text === '已改一')
  if (!pastedFirst || !pastedSecond) throw new Error('整组粘贴缺成员或内容丢失')
  expect(pastedFirst.x).toBe(984)
  expect(pastedFirst.y).toBe(564)
  expect(pastedSecond.x).toBe(984)
  expect(pastedSecond.y).toBe(564)
  expect(new Set(pastedLayers.map((layer) => layer.groupId)).size).toBe(1)
  const pastedGroupId = pastedLayers[0].groupId
  expect(pastedGroupId).not.toBeNull()
  expect(pastedGroupId).not.toBe(groupId)
  expect(state.layers.filter((layer) => layer.groupId === groupId)).toHaveLength(2)
  expect(new Set(state.selectedIds)).toEqual(new Set([pastedFirst.id, pastedSecond.id]))
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(2)
  expect(await groupMemberMarks(page)).toBe(4)
  await expect(page.getByLabel('文字内容')).toHaveCount(0)
  expect(state.textFocus).toBeNull()

  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(2)
  state = await editorState(page)
  expect(new Set(state.layers.map((layer) => layer.id))).toEqual(new Set([firstId, secondId]))
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  expect(state.selectedIds).toEqual([secondId])
  expect(layerOf(state, secondId).text).toBe('已改一')
  expect(await groupMemberMarks(page)).toBe(2)

  const cutData = await page.evaluateHandle(() => new DataTransfer())
  const cut = await dispatchClipboard(cutData, 'cut')
  expect(cut.prevented).toBe(true)
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(0)
  state = await editorState(page)
  expect(state.layers).toEqual([])
  expect(state.selectedIds).toEqual([])
  expect(state.textFocus).toBeNull()
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  expect(await groupMemberMarks(page)).toBe(0)
  expect(state.canUndo).toBe(true)

  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await editorState(page)).layers.length).toBe(2)
  state = await editorState(page)
  expect(new Set(state.layers.map((layer) => layer.id))).toEqual(new Set([firstId, secondId]))
  expect(new Set(state.layers.map((layer) => layer.groupId))).toEqual(new Set([groupId]))
  expect(layerOf(state, firstId).text).toBe('组内文字一')
  expect(layerOf(state, secondId).text).toBe('已改一')
  expect(state.selectedIds).toEqual([secondId])
  expect(await groupMemberMarks(page)).toBe(2)
})

test('组内编辑 blur 后画布拖动扩为整组：两成员同步位移，文本保留并可撤销重做、解组', async ({
  page,
}) => {
  await gotoReady(page)
  const firstId = await addPositionedText(page, '组内文字一', '700', '420')
  const secondId = await addPositionedText(page, '组内文字二', '1220', '650')
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.filter((layer) => layer.groupId).length)
    .toBe(2)

  let state = await editorState(page)
  const groupId = state.layers[0].groupId
  expect(groupId).not.toBeNull()
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  expect(new Set(state.selectedIds)).toEqual(new Set([firstId, secondId]))

  await actualPixels(page)
  await dblclickLayer(page, { x: 700, y: 420 })
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字一')
  await page.getByLabel('文字内容').fill('组内文字一改')
  await blurTextPanel(page)
  state = await editorState(page)
  expect(state.selectedIds).toEqual([firstId])
  expect(state.textFocus).toBeNull()
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')
  expect(layerOf(state, firstId).x).toBe(700)
  expect(layerOf(state, firstId).y).toBe(420)
  expect(layerOf(state, secondId).x).toBe(1220)
  expect(layerOf(state, secondId).y).toBe(650)
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  expect(await groupMemberMarks(page)).toBe(2)

  // With inline editing finished, selectedIds is still only the edited member.
  // An ordinary canvas press must restore the whole group before Fabric drag.
  const centre = await canvasCentre(page)
  const startX = centre.x + 700 - 960
  const startY = centre.y + 420 - 540
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 60, startY + 30, { steps: 12 })
  await page.mouse.up()

  await expect.poll(async () => layerOf(await editorState(page), firstId).x).toBe(760)
  state = await editorState(page)
  expect(new Set(state.selectedIds)).toEqual(new Set([firstId, secondId]))
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(2)
  expect(await groupMemberMarks(page)).toBe(2)
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  expect(layerOf(state, firstId).x).toBe(760)
  expect(layerOf(state, firstId).y).toBe(450)
  expect(layerOf(state, secondId).x).toBe(1280)
  expect(layerOf(state, secondId).y).toBe(680)
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')

  await page.keyboard.press('Escape')
  await expect.poll(async () => (await editorState(page)).selectedIds).toEqual([])
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(0)
  state = await editorState(page)
  expect(layerOf(state, firstId).x).toBe(760)
  expect(layerOf(state, firstId).y).toBe(450)
  expect(layerOf(state, secondId).x).toBe(1280)
  expect(layerOf(state, secondId).y).toBe(680)
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')

  await page.keyboard.press('Control+z')
  await expect.poll(async () => layerOf(await editorState(page), firstId).x).toBe(700)
  state = await editorState(page)
  expect(layerOf(state, firstId).x).toBe(700)
  expect(layerOf(state, firstId).y).toBe(420)
  expect(layerOf(state, secondId).x).toBe(1220)
  expect(layerOf(state, secondId).y).toBe(650)
  expect(state.layers.every((layer) => layer.groupId === groupId)).toBe(true)
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')

  await page.keyboard.press('Control+y')
  await expect.poll(async () => layerOf(await editorState(page), firstId).x).toBe(760)
  state = await editorState(page)
  expect(layerOf(state, firstId).x).toBe(760)
  expect(layerOf(state, firstId).y).toBe(450)
  expect(layerOf(state, secondId).x).toBe(1280)
  expect(layerOf(state, secondId).y).toBe(680)
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')

  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+Shift+g')
  await expect
    .poll(async () => (await editorState(page)).layers.every((layer) => layer.groupId === null))
    .toBe(true)
  state = await editorState(page)
  expect(state.layers.every((layer) => layer.groupId === null)).toBe(true)
  expect(await groupMemberMarks(page)).toBe(0)
  expect(layerOf(state, firstId).x).toBe(760)
  expect(layerOf(state, firstId).y).toBe(450)
  expect(layerOf(state, secondId).x).toBe(1280)
  expect(layerOf(state, secondId).y).toBe(680)
  expect(layerOf(state, firstId).text).toBe('组内文字一改')
  expect(layerOf(state, secondId).text).toBe('组内文字二')

  await page.keyboard.press('Escape')
  await expect.poll(async () => (await editorState(page)).selectedIds).toEqual([])
  await page.locator(`[data-layer="${firstId}"] button.ps-name`).click()
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字一改')
  await page.locator(`[data-layer="${secondId}"] button.ps-name`).click()
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字二')
})

for (const handle of ['旋转柄', 'Shift 角点', '触摸旋转柄边缘'] as const) {
  test(`2C 组内文字编辑后首次拖动${handle}只恢复整组选中，再拖整组变换可撤销`, async ({ page }) => {
    await gotoReady(page)
    const firstId = await addPositionedText(page, '左上', '800', '470')
    const secondId = await addPositionedText(page, '右下', '1120', '610')
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+g')
    await expect(page.getByLabel('组合成员')).toHaveCount(2)
    await actualPixels(page)
    const grouped = await editorState(page)
    await dblclickLayer(page, layerOf(grouped, firstId))
    await page.getByLabel('文字内容').fill('左上改')
    await blurTextPanel(page)
    const edited = await editorState(page)
    expect(edited.selectedIds).toEqual([firstId])
    const a = layerOf(edited, firstId)
    const b = layerOf(edited, secondId)
    expect(a.text).toBe('左上改')

    const centre = await canvasCentre(page)
    const rotate = handle !== 'Shift 角点'
    // 左上边界始终来自 a；整组的右下边界来自 b。Fabric 旋转柄在顶边上方 40 CSS px。
    async function drag(last: LayerSnap) {
      const right = last.x + last.width / 2
      const x = centre.x - 960 + (rotate ? (a.x - a.width / 2 + right) / 2 : right - 1)
      const y = centre.y - 540 + (rotate ? a.y - a.height / 2 - 40 : last.y + last.height / 2 - 1)
      if (handle === '触摸旋转柄边缘') {
        // 8 CSS px is inside Fabric's 24 px touch target but outside its 9 px mouse target.
        const session = await page.context().newCDPSession(page)
        try {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x: x + 8, y }],
          })
          const pressed = await editorState(page)
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: x + 80, y: y + 40 }],
          })
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          expect(new Set(pressed.selectedIds)).toEqual(new Set([firstId, secondId]))
          return
        } finally {
          await session.detach()
        }
      }
      if (!rotate) await page.keyboard.down('Shift')
      await page.mouse.move(x, y)
      await expect(page.locator('.upper-canvas')).toHaveCSS(
        'cursor',
        rotate ? 'crosshair' : /-resize$/,
      )
      await page.mouse.down()
      const pressed = await editorState(page)
      await page.mouse.move(x + 80, y + 40, { steps: 8 })
      await page.mouse.up()
      if (!rotate) await page.keyboard.up('Shift')
      expect(new Set(pressed.selectedIds)).toEqual(new Set([firstId, secondId]))
      await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(2)
    }

    await drag(a)
    const reselected = await editorState(page)
    expect(reselected.layers).toEqual(edited.layers)
    await drag(b)
    const transformed = await editorState(page)
    const p = layerOf(transformed, firstId)
    const q = layerOf(transformed, secondId)
    expect([p.groupId, q.groupId]).toEqual([a.groupId, a.groupId])
    const distance = (u: LayerSnap, v: LayerSnap) => Math.hypot(u.x - v.x, u.y - v.y)
    if (rotate) {
      expect(p.rotation).toBeGreaterThan(10)
      expect(q.rotation).toBeCloseTo(p.rotation, 5)
      expect(p.y).toBeLessThan(a.y)
      expect(q.y).toBeGreaterThan(b.y)
      expect(distance(p, q)).toBeCloseTo(distance(a, b), 5)
    } else {
      expect(p.width).toBeGreaterThan(a.width)
      expect(q.width).toBeGreaterThan(b.width)
      expect(distance(p, q)).toBeGreaterThan(distance(a, b))
    }

    await page.keyboard.press('Control+z')
    const restored = await editorState(page)
    expect(restored.layers).toEqual(edited.layers)
    expect(restored.selectedIds).toEqual(reselected.selectedIds)
    // 首次按下单成员手柄不应插入额外历史，下一次撤销直接回到文字修改前。
    await page.keyboard.press('Control+z')
    expect((await editorState(page)).layers).toEqual(grouped.layers)
  })
}

test('组内 inline 编辑后上下移按钮按整组边界禁用，整组移层并可撤销重做', async ({ page }) => {
  await gotoReady(page)
  const firstId = await addPositionedText(page, '组内文字一', '700', '420')
  const secondId = await addPositionedText(page, '组内文字二', '1220', '650')
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.filter((layer) => layer.groupId).length)
    .toBe(2)

  const thirdId = await addPositionedText(page, '顶层文字三', '960', '300')
  let state = await editorState(page)
  const groupId = layerOf(state, firstId).groupId
  expect(groupId).not.toBeNull()
  expect(layerOf(state, secondId).groupId).toBe(groupId)
  expect(layerOf(state, thirdId).groupId).toBeNull()
  expect(state.layers.map((layer) => layer.id)).toEqual([firstId, secondId, thirdId])
  expect(state.layers.map((layer) => layer.text)).toEqual([
    '组内文字一',
    '组内文字二',
    '顶层文字三',
  ])

  await actualPixels(page)
  await dblclickLayer(page, { x: 1220, y: 650 })
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字二')
  await page.getByLabel('文字内容').fill('组内文字二改')
  await blurTextPanel(page)

  state = await editorState(page)
  expect(state.selectedIds).toEqual([secondId])
  expect(state.textFocus).toBeNull()
  expect(state.layers.map((layer) => layer.id)).toEqual([firstId, secondId, thirdId])
  expect(layerOf(state, firstId).groupId).toBe(groupId)
  expect(layerOf(state, secondId).groupId).toBe(groupId)
  expect(layerOf(state, thirdId).groupId).toBeNull()
  expect(layerOf(state, firstId).text).toBe('组内文字一')
  expect(layerOf(state, secondId).text).toBe('组内文字二改')
  expect(layerOf(state, thirdId).text).toBe('顶层文字三')
  expect(layerOf(state, firstId).x).toBe(700)
  expect(layerOf(state, firstId).y).toBe(420)
  expect(layerOf(state, secondId).x).toBe(1220)
  expect(layerOf(state, secondId).y).toBe(650)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveCount(1)
  await expect(page.locator('[data-layer][data-active="true"]')).toHaveAttribute(
    'data-layer',
    secondId,
  )
  expect(await groupMemberMarks(page)).toBe(2)

  const up = page.getByRole('button', { name: '上移一层', exact: true })
  const down = page.getByRole('button', { name: '下移一层', exact: true })
  const layerIds = async () => (await editorState(page)).layers.map((layer) => layer.id).join(',')
  const rowIds = () =>
    page
      .locator('[data-layer]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-layer') ?? ''))
  await expect(up).toBeEnabled()
  await expect(down).toBeDisabled()
  await expect.poll(rowIds).toEqual([thirdId, secondId, firstId])

  await up.click()
  await expect.poll(layerIds).toBe([thirdId, firstId, secondId].join(','))
  state = await editorState(page)
  expect(state.layers.map((layer) => layer.id)).toEqual([thirdId, firstId, secondId])
  expect(state.layers.findIndex((layer) => layer.id === firstId)).toBe(1)
  expect(state.layers.findIndex((layer) => layer.id === secondId)).toBe(2)
  expect(state.layers.findIndex((layer) => layer.id === thirdId)).toBe(0)
  expect(state.selectedIds).toEqual([secondId])
  expect(layerOf(state, firstId).x).toBe(700)
  expect(layerOf(state, firstId).y).toBe(420)
  expect(layerOf(state, secondId).x).toBe(1220)
  expect(layerOf(state, secondId).y).toBe(650)
  expect(layerOf(state, secondId).text).toBe('组内文字二改')
  expect(layerOf(state, firstId).groupId).toBe(groupId)
  expect(layerOf(state, secondId).groupId).toBe(groupId)
  await expect(up).toBeDisabled()
  await expect(down).toBeEnabled()
  await expect.poll(rowIds).toEqual([secondId, firstId, thirdId])

  await down.click()
  await expect.poll(layerIds).toBe([firstId, secondId, thirdId].join(','))
  state = await editorState(page)
  expect(state.layers.map((layer) => layer.id)).toEqual([firstId, secondId, thirdId])
  expect(state.selectedIds).toEqual([secondId])
  expect(layerOf(state, secondId).text).toBe('组内文字二改')
  await expect(up).toBeEnabled()
  await expect(down).toBeDisabled()
  await expect.poll(rowIds).toEqual([thirdId, secondId, firstId])

  await page.keyboard.press('Control+z')
  await expect.poll(layerIds).toBe([thirdId, firstId, secondId].join(','))
  state = await editorState(page)
  expect(state.layers.map((layer) => layer.id)).toEqual([thirdId, firstId, secondId])
  expect(layerOf(state, secondId).text).toBe('组内文字二改')
  expect(state.selectedIds).toEqual([secondId])
  await expect(up).toBeDisabled()
  await expect(down).toBeEnabled()

  await page.keyboard.press('Control+z')
  await expect.poll(layerIds).toBe([firstId, secondId, thirdId].join(','))
  state = await editorState(page)
  expect(state.layers.map((layer) => layer.id)).toEqual([firstId, secondId, thirdId])
  expect(layerOf(state, secondId).text).toBe('组内文字二改')
  expect(state.selectedIds).toEqual([secondId])
  await expect(up).toBeEnabled()
  await expect(down).toBeDisabled()

  await page.keyboard.press('Control+y')
  await expect.poll(layerIds).toBe([thirdId, firstId, secondId].join(','))
  await page.keyboard.press('Control+y')
  await expect.poll(layerIds).toBe([firstId, secondId, thirdId].join(','))
  state = await editorState(page)
  expect(state.layers.map((layer) => layer.id)).toEqual([firstId, secondId, thirdId])
  expect(layerOf(state, secondId).text).toBe('组内文字二改')
  expect(state.selectedIds).toEqual([secondId])
  expect(layerOf(state, firstId).groupId).toBe(groupId)
  expect(layerOf(state, secondId).groupId).toBe(groupId)
  expect(layerOf(state, thirdId).groupId).toBeNull()
  await expect(up).toBeEnabled()
  await expect(down).toBeDisabled()
})

test('仅两层文字成组且在图层栈两端时，上移与下移按钮均禁用；解组后只按该层边界判断', async ({
  page,
}) => {
  await gotoReady(page)
  const firstId = await addPositionedText(page, '双层文字一', '700', '420')
  const secondId = await addPositionedText(page, '双层文字二', '1220', '650')
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await editorState(page)).selectedIds.length).toBe(2)
  await page.keyboard.press('Control+g')
  await expect
    .poll(async () => (await editorState(page)).layers.filter((layer) => layer.groupId).length)
    .toBe(2)

  await actualPixels(page)
  await dblclickLayer(page, { x: 700, y: 420 })
  await expect(page.getByLabel('文字内容')).toHaveValue('双层文字一')
  await page.getByLabel('文字内容').fill('双层文字一改')
  await blurTextPanel(page)

  let state = await editorState(page)
  expect(state.selectedIds).toEqual([firstId])
  expect(state.layers.map((layer) => layer.id)).toEqual([firstId, secondId])
  expect(layerOf(state, firstId).groupId).not.toBeNull()
  expect(layerOf(state, firstId).groupId).toBe(layerOf(state, secondId).groupId)
  expect(await groupMemberMarks(page)).toBe(2)

  const up = page.getByRole('button', { name: '上移一层', exact: true })
  const down = page.getByRole('button', { name: '下移一层', exact: true })
  await expect(up).toBeDisabled()
  await expect(down).toBeDisabled()

  // Removing the group makes the same single selection the bottom edge only.
  await page.keyboard.press('Control+Shift+g')
  await expect
    .poll(async () => (await editorState(page)).layers.every((layer) => layer.groupId === null))
    .toBe(true)
  state = await editorState(page)
  expect(state.selectedIds).toEqual([firstId])
  await expect(up).toBeEnabled()
  await expect(down).toBeDisabled()

  await up.click()
  await expect
    .poll(async () => (await editorState(page)).layers.map((layer) => layer.id).join(','))
    .toBe([secondId, firstId].join(','))
  state = await editorState(page)
  expect(state.layers.map((layer) => layer.id)).toEqual([secondId, firstId])
  expect(state.selectedIds).toEqual([firstId])
  await expect(up).toBeDisabled()
  await expect(down).toBeEnabled()
})
