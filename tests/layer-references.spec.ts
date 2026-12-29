import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, Project } from '../src/model'
import { decodeArchive } from '../src/project/archive'
import { packProject } from '../src/project/pack'
import { validateProject } from '../src/project/schema'
import { openArchive } from './budget-project'

const board = (layers: Layer[]): Project => ({ version: 1, width: 640, height: 480, layers })

const marker = (id: string, x: number, groupId?: string) => ({
  ...makeMarker(defaultMarker, 1, { x, y: 240 }), id, groupId,
})

test('2C 独立层与组同名仍可分别对齐，特殊 ID 可从画布拖动和撤销', async ({ page }) => {
  const id = '__proto__'
  const layers = [160, 280, 420].map((x, i) => ({
    ...makeMarker(defaultMarker, i + 1, { x, y: i === 2 ? 240 : 100 }),
    ...(i === 2 ? { id } : { groupId: id }),
  }))
  await openArchive(page, await packProject({ project: board(layers), files: [] }), 3)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await page.keyboard.press('Control+a')
  await expect(page.getByText('对齐所选对象', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '组合', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '左对齐', exact: true }).click()
  await page.locator(`[data-layer="${id}"] .ps-name`).click()
  const x = page.getByLabel('位置 X')
  await expect(x).toHaveValue('160')
  const bounds = await page.locator('canvas.upper-canvas').boundingBox()
  if (!bounds) throw Error('画布不可见')
  const cx = Math.round(bounds.x + bounds.width / 2)
  const cy = Math.round(bounds.y + bounds.height / 2)
  await page.mouse.move(cx - 160, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 80, cy, { steps: 5 })
  await page.mouse.up()
  await expect(x).toHaveValue('240')
  await page.keyboard.press('Control+z')
  await expect(x).toHaveValue('160')
  await page.keyboard.press('Control+z')
  await page.locator(`[data-layer="${id}"] .ps-name`).click()
  await expect(x).toHaveValue('420')
})

for (const flag of ['hidden', 'locked'] as const) {
  const group = '__proto__'
  const layers = [
    marker('constructor', 160, group),
    { ...marker('toString', 320, group), ...(flag === 'hidden' ? { visible: false } : { locked: true }) },
    marker(group, 480),
  ]
  test(`2C 旧组合含 ${flag} 成员时，画布不拆组，全选删除只影响可操作层`, async ({ page }) => {
    await openArchive(page, await packProject({ project: board(layers), files: [] }), 3)
    await page.getByRole('button', { name: '实际像素 (1)' }).click()
    const row = page.locator('[data-layer="constructor"]')
    const active = page.locator('[data-layer][data-active=true]')
    if (flag === 'locked') await expect(row.getByLabel('拖动排序')).toBeDisabled()
    await row.locator('.ps-name').click()
    await expect(active).toHaveCount(2)
    if (flag === 'locked') await expect(page.locator('.ps-delete-layer')).toBeDisabled()
    const bounds = await page.locator('canvas.upper-canvas').boundingBox()
    if (!bounds) throw Error('画布不可见')
    const x = bounds.x + bounds.width / 2 - 160
    const y = bounds.y + bounds.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 76, y + 40, { steps: 5 })
    await page.mouse.up()
    await expect(active).toHaveCount(0)
    await page.keyboard.press('Control+a')
    await expect(active).toHaveCount(1)
    await expect(active).toHaveAttribute('data-layer', group)
    await page.keyboard.press('Delete')
    await expect(page.locator('[data-layer]')).toHaveCount(2)
    await expect(active).toHaveCount(0)
    const download = page.waitForEvent('download')
    await page.keyboard.press('Control+s')
    const saved = decodeArchive(await readFile(await (await download).path()))
    const json = new TextDecoder().decode(saved.get('project.json'))
    expect(validateProject(JSON.parse(json).project).layers).toEqual(layers.slice(0, 2))
    await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
    await page.keyboard.press('Control+z')
    await expect(active).toHaveAttribute('data-layer', group)
    await expect(page.locator('[data-layer]')).toHaveCount(3)
  })

  test(`2C 列表混选 ${flag} 组后拖动独立层，Delete 只作用于画布目标`, async ({ page }) => {
    await openArchive(page, await packProject({ project: board(layers), files: [] }), 3)
    await page.getByRole('button', { name: '实际像素 (1)' }).click()
    const active = page.locator('[data-layer][data-active=true]')
    await page.locator('[data-layer="constructor"] .ps-name').click()
    await page.locator(`[data-layer="${group}"] .ps-name`).click({ modifiers: ['Control'] })
    await expect(active).toHaveCount(3)
    const bounds = await page.locator('canvas.upper-canvas').boundingBox()
    if (!bounds) throw Error('画布不可见')
    const x = Math.round(bounds.x + bounds.width / 2) + 160
    const y = Math.round(bounds.y + bounds.height / 2)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 40, y, { steps: 5 })
    await page.mouse.up()
    expect(await active.count()).toBe(1)
    await expect(active).toHaveAttribute('data-layer', group)
    await expect(page.getByLabel('位置 X')).toHaveValue('520')
    await page.keyboard.press('Delete')
    await expect(page.locator('[data-layer]')).toHaveCount(2)
    await expect(page.getByLabel('组合成员')).toHaveCount(2)
    await page.keyboard.press('Control+z')
    await expect(active).toHaveAttribute('data-layer', group)
    await page.keyboard.press('Control+z')
    await expect(page.getByLabel('位置 X')).toHaveValue('480')
  })
}

test('2C 按 Ctrl 拖动多选框空隙后，Delete 保留未移动的隐藏层', async ({ page }) => {
  const project = board([
    { ...marker('hidden', 320), visible: false },
    marker('left', 160),
    marker('right', 480),
  ])
  await openArchive(page, await packProject({ project, files: [] }), 3)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await page.locator('[data-layer="hidden"] .ps-name').click()
  for (const id of ['left', 'right'])
    await page.locator(`[data-layer="${id}"] .ps-name`).click({ modifiers: ['Control'] })
  const active = page.locator('[data-layer][data-active=true]')
  await expect(active).toHaveCount(3)
  const bounds = await page.locator('canvas.upper-canvas').boundingBox()
  if (!bounds) throw Error('画布不可见')
  const x = Math.round(bounds.x + bounds.width / 2)
  const y = Math.round(bounds.y + bounds.height / 2)
  await page.keyboard.down('Control')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up('Control')
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-layer]')).toHaveAttribute('data-layer', 'hidden')
  await page.keyboard.press('Control+z')
  await expect(active).toHaveCount(2)
  const download = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const saved = decodeArchive(await readFile(await (await download).path()))
  const json = new TextDecoder().decode(saved.get('project.json'))
  expect(validateProject(JSON.parse(json).project).layers.map((l) => l.x)).toEqual([320, 200, 520])
})

test('2C 拖排途中 Esc 或撤销会取消落点，松手不修改顺序或重做栈', async ({ page }) => {
  const project = board([marker('bottom', 120), marker('top', 360)])
  await openArchive(page, await packProject({ project, files: [] }), 2)
  const rows = page.locator('[data-layer]')
  await rows.first().locator('.ps-name').click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Control+z')
  for (const command of ['Escape', 'Control+z']) {
    const handle = await rows.first().getByLabel('拖动排序').boundingBox()
    const dest = await rows.last().boundingBox()
    if (!handle || !dest) throw Error('缺少拖动手柄或目标行')
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
    await page.mouse.down()
    await page.mouse.move(dest.x + dest.width / 2, dest.y + dest.height * 0.8, { steps: 5 })
    await expect(rows.last()).toHaveAttribute('data-drop', 'below')
    await page.keyboard.press(command)
    await page.mouse.up()
    expect(await rows.first().getAttribute('data-layer')).toBe('top')
    await expect(page.locator('[data-drop]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '撤销 (Ctrl+Z)' })).toBeDisabled()
    await page.keyboard.press('Control+y')
    await expect(page.getByLabel('位置 X')).toHaveValue('361')
  }
})

function pictures() {
  const png = new PNG({ width: 64, height: 64 })
  png.data.fill(Buffer.from([200, 50, 75, 255]))
  const bytes = PNG.sync.write(png)
  const assetId = createHash('sha256').update(bytes).digest('hex')
  const file = new File([Uint8Array.from(bytes)], '原件.png', { type: 'image/png' })
  const photo: Layer = {
    id: 'photo', assetId, name: '原件', x: 100, y: 100, width: 64, height: 64,
    visible: true, rotation: 0, opacity: 1,
  }
  const protectedLayer: Layer = {
    ...photo, id: 'shield', name: '打码图', x: 320, y: 240,
    redactions: [{
      id: 'old', kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 }, effect: 'solid',
      color: '#112233', strength: 16, brushSize: 40,
    }],
  }
  return { photo, protectedLayer, assetId, file }
}

test('2C 旧项目的单成员图片组可选区、删除和重画，Delete 不会删图', async ({ page }) => {
  const { protectedLayer, assetId, file } = pictures()
  const project = board([{ ...protectedLayer, groupId: 'orphan' }])
  await openArchive(page, await packProject({ project, files: [{ id: assetId, file }] }), 1)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await page.locator('[data-layer="shield"] .ps-name').click()
  await page.keyboard.press('r')
  const region = page.getByRole('button', { name: /^区域 1/ })
  await region.click()
  await expect(region).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Delete')
  await expect(page.getByText('尚未添加打码区域')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(region).toBeVisible()
  await page.keyboard.press('Control+y')
  await expect(page.getByText('尚未添加打码区域')).toBeVisible()
  const bounds = await page.locator('canvas.upper-canvas').boundingBox()
  if (!bounds) throw Error('画布不可见')
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x - 15, y - 15)
  await page.mouse.down()
  await page.mouse.move(x + 15, y + 15, { steps: 4 })
  await page.mouse.up()
  await expect(region).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  const row = page.locator('[data-layer="shield"]')
  await expect(row.getByLabel('组合成员')).toBeVisible()
  await expect(row.getByLabel('已打码')).toBeVisible()
})

test('2C 复制打码图片后保留遮挡、独立区域与一份原图，保存后可重开', async ({ page, context }) => {
  const { photo, protectedLayer, assetId, file } = pictures()
  const project = board([photo, protectedLayer])
  await openArchive(page, await packProject({ project, files: [{ id: assetId, file }] }), 2)
  await page.locator('[data-layer="shield"] .ps-name').click()
  await page.keyboard.press('Control+d')
  await expect(page.getByLabel('已打码', { exact: true })).toHaveCount(2)
  await expect(page.locator('[data-layer] img')).toHaveCount(1)
  const save = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const saved = await readFile(await (await save).path())
  const archive = decodeArchive(saved)
  expect([...archive.keys()].filter((name) => name.startsWith('assets/'))).toEqual(['assets/' + assetId])
  const manifest = JSON.parse(new TextDecoder().decode(archive.get('project.json'))) as { project: unknown }
  const { layers } = validateProject(manifest.project)
  expect(layers[1]).toEqual(protectedLayer)
  expect(layers[2].redactions![0].id).not.toBe('old')
  expect(layers[2].assetId).toBe(assetId)
  const reopened = await context.newPage()
  await openArchive(reopened, saved, 3)
  await expect(reopened.getByLabel('已打码', { exact: true })).toHaveCount(2)
  const download = reopened.waitForEvent('download')
  await reopened.keyboard.press('Control+e')
  const result = PNG.sync.read(await readFile(await (await download).path()))
  for (const [x, y, rgb] of [[100, 100, [200, 50, 75]], [300, 220, [17, 34, 51]], [360, 280, [17, 34, 51]]] as const) {
    const offset = (y * result.width + x) * 4
    expect([...result.data.subarray(offset, offset + 4)]).toEqual([...rgb, 255])
  }
})
