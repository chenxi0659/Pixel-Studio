import { expect, test, type Locator, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { assetContentId } from '../src/assets/fileInfo'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer } from '../src/model'
import { packProject } from '../src/project/pack'
import { createTextLayer } from '../src/text'
import { openArchive } from './budget-project'
import { button, download } from './png-helpers'

const group = (page: Page) => page.locator('[data-group="g"]')
const layer = (page: Page, id: string) => page.locator(`[data-layer="${id}"]`)
const child = (page: Page, id: string) =>
  page.locator(`[data-source-id="${id}"][data-redaction="r"]`)
const toggle = (row: Locator) => row.locator('button[aria-expanded]')

async function order(rows: Locator, expected: string[]) {
  await expect
    .poll(() => rows.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-layer') ?? '组')))
    .toEqual(expected)
}

async function clean(page: Page) {
  await expect(page.locator('header').getByText('未保存', { exact: true })).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
}

async function openMarkers(page: Page, ids: string[]) {
  const layers = ids.map((id, i) => ({
    ...makeMarker(defaultMarker, i + 1, { x: 60 + i * 100, y: 60 }),
    id,
    name: '同名',
    groupId: id === 'low' || id === 'high' ? 'g' : undefined,
  }))
  const bytes = await packProject({
    project: { version: 2, width: 420, height: 120, layers },
    files: [],
  })
  await openArchive(page, bytes, layers.length)
}

async function openPhotos(page: Page) {
  const png = new PNG({ width: 64, height: 64 })
  png.data.fill(255)
  const file = new File([Uint8Array.from(PNG.sync.write(png))], '图.png', { type: 'image/png' })
  const assetId = await assetContentId(await file.arrayBuffer())
  const photo: Layer = {
    id: 'a',
    name: '同名',
    groupId: 'g',
    assetId,
    visible: true,
    opacity: 1,
    x: 32,
    y: 32,
    width: 64,
    height: 64,
    rotation: 0,
    redactions: [
      {
        id: 'r',
        kind: 'rect',
        rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
        effect: 'solid',
        color: '#112233',
        strength: 16,
        brushSize: 40,
      },
    ],
  }
  const layers = [photo, { ...photo, id: 'b', x: 96 }]
  const bytes = await packProject({
    project: { version: 2, width: 128, height: 64, layers },
    files: [{ id: assetId, file }],
  })
  await openArchive(page, bytes, layers.length)
  return bytes
}

test('2F 交错组共享折叠，组标题整选、Ctrl 切换及按真实层序 Shift 连选', async ({ page }) => {
  // 独立层 g 与组合 g 同 ID，位于两个同名成员之间。
  await openMarkers(page, ['low', 'g', 'high', 'top'])
  const rows = page.locator('[data-group], [data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  const names = group(page).locator('button.ps-group-name')
  const arrows = toggle(group(page))
  await order(rows, ['top', '组', 'high', 'g', '组', 'low'])
  await arrows.first().click()
  await order(rows, ['top', '组', 'g', '组'])
  await names.last().click()
  await expect(arrows.first()).toHaveAttribute('aria-expanded', 'false')
  await expect(arrows.last()).toHaveAttribute('aria-expanded', 'false')
  await arrows.last().click()
  await order(active, ['high', 'low'])

  const top = layer(page, 'top').locator('.ps-name')
  await top.click({ modifiers: ['Control'] })
  await order(active, ['top', 'high', 'low'])
  await names.first().click({ modifiers: ['Control'] })
  await order(active, ['top'])
  await names.first().click({ modifiers: ['Shift'] })
  await order(active, ['top', 'high', 'low'])
  await top.click()
  await names.last().click({ modifiers: ['Shift'] })
  await order(active, ['top', 'high', 'g', 'low'])
  await clean(page)
})

test('2F 键盘折叠图片和组合，保留同名同区域 ID 的独立选中，不写历史', async ({ page }) => {
  await openPhotos(page)
  const photo = toggle(layer(page, 'a'))
  const folder = toggle(group(page))
  await expect(group(page).getByRole('button')).toHaveCount(2)
  await child(page, 'a').locator('.ps-name').click()
  for (const [arrow, remaining] of [
    [photo, 1],
    [folder, 0],
  ] as const) {
    await expect(arrow).toHaveAccessibleName(/\S/)
    await arrow.press('Space')
    await expect(arrow).toHaveAttribute('aria-expanded', 'false')
    await expect(child(page, 'a')).toHaveCount(0)
    await expect(child(page, 'b')).toHaveCount(remaining)
    await expect(button(page, '返回来源')).toBeVisible()
    await expect(arrow).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(arrow).toHaveAttribute('aria-expanded', 'true')
    await expect(child(page, 'a')).toHaveAttribute('data-active', 'true')
    await expect(child(page, 'b')).toHaveAttribute('data-active', 'false')
  }
  await clean(page)
  await expect(button(page, '重做 (Ctrl+Y)')).toBeDisabled()
})

test('2F 窄栏长名称可折叠且不横向溢出，左右键不移动选中项', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await openPhotos(page)
  const splitter = page.getByRole('separator', { name: '调整面板宽度' })
  for (let i = 0; i < 3; i++) await splitter.press('ArrowRight')
  await expect(splitter).toHaveAttribute('aria-valuenow', '260')
  await layer(page, 'a').locator('.ps-name').dblclick()
  const name = page.getByLabel('图层名称', { exact: true })
  await name.fill('图片'.repeat(50))
  await name.press('Enter')
  const list = page.locator('.ps-list')
  expect(await list.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const fold = toggle(layer(page, 'a'))
  await fold.press('ArrowLeft')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await fold.press('ArrowRight')
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Control+z')
  await expect(layer(page, 'a').locator('.ps-name span')).toHaveText('同名')
  await clean(page)
})

test('2F 空选时收起侧栏保留两级折叠，同页重开同一项目恢复默认展开', async ({ page }) => {
  const bytes = await openPhotos(page)
  const photo = toggle(layer(page, 'a'))
  const folder = toggle(group(page))
  await photo.click()
  await folder.click()
  await button(page, '收起右侧面板').click()
  await button(page, '展开右侧面板').click()
  await expect(folder).toHaveAttribute('aria-expanded', 'false')
  await folder.click()
  await expect(photo).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle(layer(page, 'b'))).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(0)
  await folder.click()
  await clean(page)
  // openArchive 会导航到首页；这里必须让原来的 EditorShell 继续挂载。
  const invalid = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (
    await invalid
  ).setFiles({ name: '坏包.pixproj', mimeType: 'application/zip', buffer: Buffer.from([0]) })
  await expect(page.locator('.notice')).toBeVisible()
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  await expect(folder).toHaveAttribute('aria-expanded', 'false')
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  const buffer = Buffer.from(bytes)
  await (await opening).setFiles({ name: '预算.pixproj', mimeType: 'application/zip', buffer })
  await expect(folder).toHaveAttribute('aria-expanded', 'true')
  await expect(photo).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('[data-redaction]')).toHaveCount(2)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  await clean(page)
})

test('2F 组合折叠后仍提示隐藏打码并阻止导出，一次撤销恢复遮挡像素', async ({ page }) => {
  await openPhotos(page)
  await child(page, 'a').getByLabel('隐藏打码层').click()
  await toggle(layer(page, 'a')).click()
  await toggle(group(page)).click()
  await expect(page.locator('[data-redaction]')).toHaveCount(0)
  await expect(group(page)).toHaveAttribute('data-risk', 'true')
  let downloads = 0
  page.on('download', () => downloads++)
  await page.keyboard.press('Control+e')
  await expect(page.locator('.notice')).toContainText('隐藏的打码层')
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  expect(downloads).toBe(0)
  await page.keyboard.press('Control+z')
  await expect(group(page)).not.toHaveAttribute('data-risk', 'true')
  await clean(page)
  const result = await download(page, 128, 64, () => page.keyboard.press('Control+e'))
  expect(result.at(32, 32)).toEqual([17, 34, 51, 255])
  expect(downloads).toBe(1)
})

test('2F 单成员文字组点标题保持折叠，双击画布才展开并滚到目标', async ({ page }) => {
  const layers = [
    { ...createTextLayer(1, 480, 360), id: 'only', groupId: 'g' },
    ...Array.from({ length: 20 }, (_, i) => makeMarker(defaultMarker, i + 1, { x: 90, y: 60 })),
  ]
  const bytes = await packProject({
    project: { version: 2, width: 960, height: 720, layers },
    files: [],
  })
  await openArchive(page, bytes, layers.length)
  const fold = toggle(group(page))
  await fold.click()
  await group(page).locator('.ps-group-name').click()
  await expect(group(page)).toHaveAttribute('data-selected', 'true')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await page.locator('.ps-list').evaluate((list) => {
    list.scrollTop = 0
  })
  await page.locator('.upper-canvas').dblclick()
  await expect(page.getByLabel('文字内容')).toBeFocused()
  await expect(layer(page, 'only')).toBeInViewport({ ratio: 0.95 })
  await clean(page)
})

test('2F 展开组的标题始终指向段首，指示线对应实际落点', async ({ page }) => {
  await openMarkers(page, ['bottom', 'low', 'high'])
  const source = layer(page, 'bottom').getByLabel('拖动排序')
  const target = group(page)
  await source.hover()
  await page.mouse.down()
  const bounds = await target.boundingBox()
  if (!bounds) throw Error('未找到组合标题')
  await page.mouse.move(bounds.x + 64, bounds.y + bounds.height * 0.75, { steps: 6 })
  await expect(target).toHaveAttribute('data-drop', 'above', { timeout: 1000 })
  await page.mouse.up()
  await order(page.locator('[data-layer]'), ['bottom', 'high', 'low'])
  await page.keyboard.press('Control+z')
  await clean(page)
})

for (const above of [true, false]) {
  test(`2F 未选中层拖至折叠组${above ? '上' : '下'}半部，整段外落位并可撤销`, async ({ page }) => {
    await openMarkers(page, ['bottom', 'low', 'high', 'top'])
    const source = layer(page, above ? 'bottom' : 'top')
    await toggle(group(page)).click()
    await layer(page, above ? 'top' : 'bottom')
      .locator('.ps-name')
      .click()
    await expect(source).toHaveAttribute('data-active', 'false')
    const handle = await source.getByLabel('拖动排序').boundingBox()
    const target = await group(page).boundingBox()
    if (!handle || !target) throw Error('未找到拖动手柄或折叠组标题')
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
    await page.mouse.down()
    await page.mouse.move(
      target.x + target.width / 2,
      target.y + target.height * (above ? 0.25 : 0.75),
      { steps: 8 },
    )
    await page.mouse.up()
    await expect(source).toHaveAttribute('data-active', 'true')
    await toggle(group(page)).click()
    const rows = page.locator('[data-layer]')
    await order(rows, above ? ['top', 'bottom', 'high', 'low'] : ['high', 'low', 'top', 'bottom'])
    await page.keyboard.press('Control+z')
    await order(rows, ['top', 'high', 'low', 'bottom'])
    await expect(source).toHaveAttribute('data-active', 'true')
    await clean(page)
    await expect(button(page, '重做 (Ctrl+Y)')).toBeEnabled()
  })
}
