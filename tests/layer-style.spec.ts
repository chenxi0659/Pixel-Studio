import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { assetContentId } from '../src/assets/fileInfo'
import { normalizeAdjustments } from '../src/adjustments'
import { normalizeDecoration } from '../src/decoration'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, Project } from '../src/model'
import { decodeArchive } from '../src/project/archive'
import { packProject } from '../src/project/pack'
import { openArchive, openAtLimit } from './budget-project'
import { button, download, field } from './png-helpers'

const row = (p: Page, id: string) => p.locator(`[data-layer="${id}"] .ps-name`)
const item = (p: Page, name: string) => p.getByRole('menuitem', { name, exact: true })
const right = { button: 'right' } as const
const menu = (p: Page) => p.getByRole('menu', { name: '图层操作' })
const dialog = (p: Page) => p.getByRole('dialog', { name: '复制样式' })
const undo = (p: Page) => button(p, '撤销 (Ctrl+Z)')

async function sample() {
  const png = new PNG({ width: 64, height: 64 })
  png.data.fill(Buffer.from([96, 155, 198, 255]))
  const file = new File([Uint8Array.from(PNG.sync.write(png))], '原图.png', { type: 'image/png' })
  const assetId = await assetContentId(await file.arrayBuffer())
  const source: Layer = {
    id: 'source',
    assetId,
    name: '来源',
    x: 55,
    y: 64,
    width: 64,
    height: 64,
    rotation: 0,
    opacity: 0.5,
    visible: true,
    decoration: {
      radius: 14,
      borderWidth: 4,
      borderColor: '#ff00ff',
      padding: 9,
      shadow: true,
      shadowColor: '#336699',
      shadowOpacity: 70,
      shadowX: 3,
      shadowY: 5,
      shadowBlur: 4,
    },
    adjustments: { saturation: -90, exposure: 40, temperature: 15, contrast: 80 },
  }
  const target: Layer = {
    ...source,
    id: 'target',
    name: '目标',
    x: 180,
    width: 52,
    height: 80,
    rotation: 12,
    opacity: 1,
    flipX: true,
    mask: 'ellipse',
    maskAngle: 9,
    innerZoom: 1.1,
    innerX: 0.02,
    crop: { x: 0.15, y: 0.1, width: 0.7, height: 0.8 },
    decoration: { radius: 2, padding: 3, background: 'solid', backgroundColor: '#112233' },
    adjustments: { brightness: -5, contrast: -9, sharpness: 2 },
    redactions: [
      {
        id: 'r',
        effect: 'solid',
        // Even channels round-trip through an 8-bit premultiplied 50% alpha buffer.
        color: '#102030',
        kind: 'rect',
        strength: 16,
        brushSize: 40,
        rect: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
      },
    ],
  }
  const marker = { ...makeMarker(defaultMarker, 7, { x: 300, y: 64 }), id: 'marker' }
  const project: Project = { version: 2, width: 360, height: 128, layers: [source, target, marker] }
  return { project, files: [{ id: assetId, file }] }
}

async function saved(page: Page): Promise<Layer[]> {
  const next = page.waitForEvent('download')
  await page.keyboard.press('Control+Shift+s')
  const files = decodeArchive(await readFile(await (await next).path()))
  const manifest = JSON.parse(new TextDecoder().decode(files.get('project.json')))
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  return manifest.project.layers
}

async function copy(page: Page, names?: string[]) {
  await row(page, 'source').click(right)
  await expect(menu(page)).toBeVisible()
  await item(page, '复制样式').click()
  const panel = dialog(page)
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(7)
  if (names) {
    await button(page, '清空').click()
    await expect(button(page, '确认复制')).toBeDisabled()
    for (const name of names) await panel.getByRole('checkbox', { name, exact: true }).check()
  }
  await button(page, '确认复制').click()
  await expect(panel).toHaveCount(0)
  await expect(undo(page)).toBeDisabled()
}

async function paste(page: Page, id = 'target') {
  await row(page, id).click(right)
  await item(page, '粘贴样式').click()
  await expect(menu(page)).toHaveCount(0)
}

test('2H 七类样式跨画布和列表应用，保留裁剪、蒙版、打码、素材和未列字段，一步撤销重做', async ({
  page,
}) => {
  const data = await sample()
  await openArchive(page, await packProject(data), 3)
  const before = await saved(page)
  const [source, target, marker] = before
  await copy(page)
  await row(page, 'marker').click()
  await row(page, 'target').click({ modifiers: ['Control'] })
  const board = page.locator('.ps-board-overlay')
  const rect = (await board.boundingBox())!
  await page.mouse.click(rect.x + (rect.width * 300) / 360, rect.y + rect.height / 2, right)
  await expect(item(page, '粘贴样式')).toContainText('2/2 层')
  await item(page, '粘贴样式').click()
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
  const after = await saved(page)
  const { decoration, adjustments, ...rest } = after[1]
  expect({ ...rest, decoration: target.decoration, adjustments: target.adjustments }).toEqual({
    ...target,
    opacity: 0.5,
  })
  expect(normalizeDecoration(decoration!)).toEqual({
    ...normalizeDecoration(source.decoration!),
    padding: 3,
    background: 'solid',
    backgroundColor: '#112233',
  })
  expect(normalizeAdjustments(adjustments!)).toEqual({
    ...normalizeAdjustments(target.adjustments!),
    saturation: -90,
    exposure: 40,
    temperature: 15,
  })
  expect(after[0]).toEqual(source)
  expect(after[2]).toEqual({ ...marker, opacity: 0.5 })
  const png = await download(page, 360, 128, () => page.keyboard.press('Control+e'))
  expect(png.at(180, 64)).toEqual([16, 32, 48, 128])
  await paste(page)
  await undo(page).click()
  await expect(undo(page)).toBeDisabled()
  expect(await saved(page)).toEqual(before)
  await button(page, '重做 (Ctrl+Y)').click()
  expect(await saved(page)).toEqual(after)
})

test('2H 选择性复制保留快照，取消不覆盖，锁定与不兼容层禁用，同 ID 重开清空', async ({ page }) => {
  const data = await sample()
  const bytes = await packProject(data)
  await openArchive(page, bytes, 3)
  const before = await saved(page)
  await copy(page, ['圆角', '曝光'])
  await row(page, 'marker').click(right)
  await expect(item(page, '粘贴样式')).toBeDisabled()
  await item(page, '复制样式').click()
  await expect(dialog(page).getByRole('checkbox')).toHaveCount(1)
  await button(page, '取消').click()
  await row(page, 'source').click()
  await button(page, '删除图层 (Delete)').click()
  await page.locator('[data-layer=marker]').getByRole('button', { name: '锁定图层' }).click()
  await row(page, 'marker').click()
  await row(page, 'target').click({ modifiers: ['Control'] })
  await row(page, 'target').click(right)
  await expect(item(page, '粘贴样式')).toBeDisabled()
  await page.keyboard.press('Escape')
  await row(page, 'target').click()
  await paste(page)
  const [target, marker] = await saved(page)
  expect(target).toEqual({
    ...before[1],
    decoration: { ...before[1].decoration, radius: 14 },
    adjustments: { ...before[1].adjustments, exposure: 40 },
  })
  expect(marker).toEqual({ ...before[2], locked: true })
  page.once('dialog', (d) => d.accept())
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (
    await chooser
  ).setFiles({ name: '重开.pixproj', mimeType: 'application/zip', buffer: Buffer.from(bytes) })
  await expect(row(page, 'source')).toBeVisible()
  await row(page, 'target').click(right)
  await expect(item(page, '粘贴样式')).toBeDisabled()
})

test('2H 组内粘贴只改成员，右键结算属性输入，分步撤销且返回整组', async ({ page }) => {
  const data = await sample()
  const [, target, marker] = data.project.layers
  target.groupId = marker.groupId = 'mixed'
  await openArchive(page, await packProject(data), 3)
  await copy(page, ['透明度'])
  await row(page, 'target').click(right)
  await item(page, '进入组内编辑').click()
  await field(page, '位置 X').fill('198')
  await paste(page)
  const layers = await saved(page)
  expect(layers[1]).toMatchObject({ x: 198, opacity: 0.5, groupId: 'mixed' })
  expect(layers[2]).toMatchObject({ opacity: 1, groupId: 'mixed' })
  await undo(page).click()
  await expect(field(page, '不透明度')).toHaveValue('100')
  await expect(field(page, '位置 X')).toHaveValue('198')
  await undo(page).click()
  await expect(field(page, '位置 X')).toHaveValue('180')
  await button(page, '返回整组').click()
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
  await expect(undo(page)).toBeDisabled()
})

test('2H 清单已满时样式整批拒绝，选择、历史和像素不变', async ({ page }) => {
  await openAtLimit(page, await sample())
  await copy(page)
  await row(page, 'marker').click()
  await row(page, 'target').click({ modifiers: ['Control'] })
  const pixels = async () =>
    (await download(page, 360, 128, () => page.keyboard.press('Control+e'))).data
  const before = await pixels()
  await paste(page)
  await expect(page.getByText(/无法修改项目/)).toBeVisible()
  await expect(undo(page)).toBeDisabled()
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
  expect((await pixels()).equals(before)).toBe(true)
})
