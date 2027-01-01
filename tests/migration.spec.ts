import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { Layer, ProjectV1 } from '../src/model'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { createTextLayer } from '../src/text'
import { openArchive, simulateManifestLimit, TEST_MANIFEST_BYTES } from './budget-project'
import { snapshot } from './draft-record'
import { enterEditor } from './enterEditor'

// Build a V1 fixture without calling the current serializer or migration code.
const source = new PNG({ width: 64, height: 64 })
source.data.fill(Buffer.from([80, 120, 160, 255]))
const png = PNG.sync.write(source)
const assetId = createHash('sha256').update(png).digest('hex')
const image: Layer = {
  id: 'a',
  name: '同名',
  groupId: 'stamp',
  assetId,
  x: 48,
  y: 48,
  width: 64,
  height: 64,
  rotation: 0,
  opacity: 1,
  visible: true,
  redactions: [
    {
      id: 'r',
      effect: 'solid',
      color: '#112233',
      kind: 'rect',
      strength: 16,
      brushSize: 40,
      rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    },
  ],
}
const legacy: ProjectV1 = {
  version: 1,
  width: 256,
  height: 96,
  layers: [
    image,
    { ...image, id: 'b', x: 128, mask: 'circle', flipX: true, adjustments: { brightness: -50 } },
    {
      id: 'stamp',
      name: '序号',
      marker: { color: '#123abc', number: 3 },
      x: 208,
      y: 48,
      rotation: 0,
      width: 48,
      height: 48,
      opacity: 1,
      visible: true,
    },
    { ...createTextLayer(1, 128, 48), id: 'hidden', locked: true, visible: false },
  ],
}
const manifest = {
  format: 'pixel-studio',
  formatVersion: 1,
  project: legacy,
  assets: [{ id: assetId, name: '原图.png', mime: 'image/png', size: png.byteLength }],
}
function archive(fields: object = {}) {
  return encodeArchive(
    new Map([
      ['project.json', Buffer.from(JSON.stringify({ ...manifest, ...fields }))],
      ['assets/' + assetId, png],
    ]),
  )
}
function oversizedV2() {
  const hidden = { ...createTextLayer(1, 1e-6, 0), visible: false }
  const project = { ...legacy, version: 2, layers: [hidden] }
  const compact = () =>
    Buffer.from(
      JSON.stringify({ ...manifest, formatVersion: 2, project, assets: [] }).replace(
        '"x":0.000001',
        '"x":1e-6',
      ),
    )
  hidden.text.content += 'x'.repeat(TEST_MANIFEST_BYTES - compact().length)
  return encodeArchive(new Map([['project.json', compact()]]))
}

const idle = (page: Page) => expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })
const active = (page: Page) => page.locator('[data-layer][data-active=true]')
const undo = (page: Page) => page.getByRole('button', { name: '撤销 (Ctrl+Z)' })
async function download(page: Page, shortcut: string) {
  const next = page.waitForEvent('download')
  await page.keyboard.press(shortcut)
  const bytes = await readFile(await (await next).path())
  await idle(page)
  return bytes
}
async function checkScene(page: Page) {
  await expect(undo(page)).toBeDisabled()
  await page.locator('[data-layer=a] .ps-name').click()
  await expect(active(page)).toHaveCount(2)
  await expect(page.locator('[data-layer=b]')).toHaveAttribute('data-active', 'true')
  const result = PNG.sync.read(await download(page, 'Control+e'))
  expect([result.width, result.height]).toEqual([256, 96])
  const pixel = (x: number, y = 48) => [
    ...result.data.subarray((256 * y + x) * 4, (256 * y + x + 1) * 4),
  ]
  expect(pixel(48)).toEqual([17, 34, 51, 255])
  expect(pixel(128)).toEqual(pixel(48))
  expect(pixel(24)).toEqual([80, 120, 160, 255])
  expect(pixel(104)).toEqual([40, 60, 80, 255])
  expect(pixel(98, 18)).toEqual([0, 0, 0, 0])
  return result.data
}
function checkV2(bytes: Uint8Array, layers = legacy.layers) {
  const entries = decodeArchive(bytes)
  expect(entries.size).toBe(2)
  expect(Buffer.from(entries.get('assets/' + assetId)!).equals(png)).toBe(true)
  expect(JSON.parse(new TextDecoder().decode(entries.get('project.json')))).toEqual({
    ...manifest,
    formatVersion: 2,
    project: { ...legacy, version: 2, layers },
  })
}

test('2E 旧图的非对称遮挡经裁剪、翻转、旋转、整组移动和重开后逐像素一致', async ({
  page,
  browser,
}) => {
  // Crop to the central half, then flip horizontally and rotate clockwise. The
  // upper-left protected quarter in source space lands at the bottom right.
  const layers = legacy.layers.map((layer) =>
    layer.id === 'a'
      ? {
          ...layer,
          crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
          flipX: true,
          rotation: 90,
          redactions: [
            {
              ...image.redactions![0],
              kind: 'rect' as const,
              rect: { x: 0.25, y: 0.25, width: 0.25, height: 0.25 },
            },
          ],
        }
      : layer,
  )
  await openArchive(page, archive({ project: { ...legacy, layers } }), 4)
  const read = async (p: Page) => PNG.sync.read(await download(p, 'Control+e')).data
  const at = (data: Buffer, x: number, y: number) => [
    ...data.subarray((y * 256 + x) * 4, (y * 256 + x + 1) * 4),
  ]
  const initial = await read(page)
  const cover = [17, 34, 51, 255]
  expect(at(initial, 60, 60)).toEqual(cover)
  expect(at(initial, 36, 60)).toEqual([80, 120, 160, 255])
  expect(at(initial, 60, 36)).toEqual([80, 120, 160, 255])
  await page.locator('[data-layer=a] .ps-name').click()
  await page.keyboard.press('Shift+ArrowRight')
  const moved = await read(page)
  expect(at(moved, 52, 60)).toEqual([80, 120, 160, 255])
  expect(at(moved, 84, 60)).toEqual(cover)
  expect(at(moved, 150, 48)).toEqual(cover)
  await page.keyboard.press('Control+z')
  expect((await read(page)).equals(initial)).toBe(true)
  await page.keyboard.press('Control+y')
  expect((await read(page)).equals(moved)).toBe(true)
  const fresh = await browser.newPage()
  try {
    await openArchive(fresh, await download(page, 'Control+Shift+s'), 4)
    expect((await read(fresh)).equals(moved)).toBe(true)
  } finally {
    await fresh.close()
  }
})

test('2F 旧图折叠不改变存档，双击组内遮挡只展开它的祖先', async ({ page }) => {
  await openArchive(page, archive(), 4)
  const group = page.locator('[data-group=stamp] button[aria-expanded]')
  const branch = (id: string) => page.locator(`[data-layer=${id}] button[aria-expanded]`)
  await branch('a').click()
  await branch('b').click()
  await group.click()
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(dirty(page)).toHaveCount(0)
  checkV2(await download(page, 'Control+Shift+s'))
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('1')
  const box = (await page.locator('.upper-canvas').boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2 - 80, box.y + box.height / 2)
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(branch('a')).toHaveAttribute('aria-expanded', 'true')
  await expect(branch('b')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('[data-redaction]')).toHaveAttribute('data-source-id', 'a')
  await expect(page.locator('[data-redaction]')).toHaveAttribute('data-active', 'true')
  await expect(undo(page)).toBeDisabled()
  await expect(dirty(page)).toHaveCount(0)
})

test('2E 组内同素材同区域 ID 可独立选择、移动、删除与撤销', async ({ page }) => {
  await openArchive(page, archive(), 4)
  const row = page.locator('[data-source-id=a][data-redaction=r]')
  const original = PNG.sync.read(await download(page, 'Control+e')).data
  await expect(row).toHaveCount(1)
  await row.locator('.ps-name').click()
  await expect(row).toHaveAttribute('data-active', 'true')
  await expect(active(page)).toHaveCount(0)
  await page.keyboard.press('Shift+ArrowRight')
  const moved = PNG.sync.read(await download(page, 'Control+e')).data
  const pixel = (x: number) => [...moved.subarray((48 * 256 + x) * 4, (48 * 256 + x + 1) * 4)]
  expect(pixel(36)).toEqual([80, 120, 160, 255])
  expect(pixel(70)).toEqual([17, 34, 51, 255])
  expect(pixel(116)).toEqual([17, 34, 51, 255])
  await page.keyboard.press('Delete')
  await expect(row).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(4)
  await expect(page.locator('[data-source-id=b][data-redaction=r]')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(row).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Control+z')
  expect(PNG.sync.read(await download(page, 'Control+e')).data.equals(original)).toBe(true)
})

function clipboard(page: Page, type: 'copy' | 'cut' | 'paste', token?: string) {
  return page.evaluate(
    ({ type, token }) => {
      const data = new DataTransfer()
      if (token) data.setData('text/plain', token)
      document.dispatchEvent(new ClipboardEvent(type, { bubbles: true, clipboardData: data }))
      return data.getData('text/plain')
    },
    { type, token },
  )
}

test('2E 剪切组内最后一层打码后缩放视口仍能粘回来源，撤销分两步', async ({ page }) => {
  await openArchive(page, archive(), 4)
  const pixels = async () => PNG.sync.read(await download(page, 'Control+e')).data
  const original = await pixels()
  const row = page.locator('[data-source-id=b]')
  await row.locator('.ps-name').click()
  const token = await clipboard(page, 'cut')
  expect(token).toMatch(/^Pixel Studio · /)
  await expect(row).toHaveCount(0)
  await expect(active(page)).toHaveCount(2)
  await page.keyboard.press('1')
  await clipboard(page, 'paste', token)
  await expect(row).toHaveAttribute('data-active', 'true')
  await expect(row).not.toHaveAttribute('data-redaction', 'r')
  await expect(page.locator('[data-source-id=a]')).toHaveAttribute('data-redaction', 'r')
  expect((await pixels()).equals(original)).toBe(true)
  await page.keyboard.press('Control+z')
  await expect(row).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(row).toHaveAttribute('data-redaction', 'r')
  await expect(row).toHaveAttribute('data-active', 'true')
  await expect(undo(page)).toBeDisabled()
})

test('2E 双击组内遮挡、复制改色和重排，粘到另一张图后重开保持来源、锁和像素', async ({
  page,
  browser,
}) => {
  await openArchive(page, archive(), 4)
  const first = page.locator('[data-source-id=a]')
  const second = page.locator('[data-source-id=b]')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.keyboard.press('1')
  const box = (await page.locator('.upper-canvas').boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2 - 80, box.y + box.height / 2)
  await expect(first).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Control+d')
  await expect(first).toHaveCount(2)
  const copy = page.locator('[data-source-id=a]:not([data-redaction=r])')
  await expect(copy).toHaveAttribute('data-active', 'true')
  await button('红色').click()
  const pixels = async () => PNG.sync.read(await download(page, 'Control+e')).data
  const at = (data: Buffer, x: number) => [
    ...data.subarray((48 * 256 + x) * 4, (48 * 256 + x + 1) * 4),
  ]
  expect(at(await pixels(), 48)).toEqual([222, 67, 67, 255])
  await button('下移一层').click()
  await expect(copy).toHaveAttribute('data-active', 'true')
  expect(at(await pixels(), 48)).toEqual([17, 34, 51, 255])
  // Pick the lower duplicate explicitly. Its upper sibling and the group must stay put.
  await copy.locator('.ps-name').click()
  await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 68, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(copy).toHaveAttribute('data-active', 'true')
  const offset = await pixels()
  expect(at(offset, 36)).toEqual([17, 34, 51, 255])
  expect(at(offset, 70)).toEqual([222, 67, 67, 255])
  expect(at(offset, 116)).toEqual([17, 34, 51, 255])
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(at(await pixels(), 48)).toEqual([222, 67, 67, 255])
  await page.keyboard.press('Control+y')
  const token = await clipboard(page, 'copy')
  expect(token).toMatch(/^Pixel Studio · /)
  await second.locator('.ps-name').click()
  await clipboard(page, 'paste', token)
  await expect(second).toHaveCount(2)
  const pasted = page.locator('[data-source-id=b]:not([data-redaction=r])')
  await expect(pasted).toHaveAttribute('data-active', 'true')
  expect(await pasted.getAttribute('data-redaction')).not.toEqual(
    await copy.getAttribute('data-redaction'),
  )
  await pasted.getByRole('button', { name: '锁定打码层' }).click()
  const result = await pixels()
  expect(at(result, 48)).toEqual([17, 34, 51, 255])
  expect(at(result, 128)).toEqual([222, 67, 67, 255])
  const saved = await download(page, 'Control+Shift+s')
  expect(decodeArchive(saved).size).toBe(2)
  const fresh = await browser.newPage()
  try {
    await openArchive(fresh, saved, 4)
    await expect(fresh.locator('[data-redaction]')).toHaveCount(4)
    await expect(fresh.locator('[data-source-id=b]').getByLabel('解锁打码层')).toHaveCount(1)
    expect(PNG.sync.read(await download(fresh, 'Control+e')).data.equals(result)).toBe(true)
  } finally {
    await fresh.close()
  }
})

test('2E 隐藏与锁定同一子层后草稿恢复仍拒绝导出，显示后恢复原遮挡', async ({ page }) => {
  await openArchive(page, archive(), 4)
  const original = PNG.sync.read(await download(page, 'Control+e')).data
  const row = page.locator('[data-source-id=a][data-redaction=r]')
  await row.getByRole('button', { name: '隐藏打码层' }).click()
  await row.getByRole('button', { name: '锁定打码层' }).click()
  await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout: 10000 })
  const draft = await snapshot(page)
  const bytes = decodeArchive(Uint8Array.from(draft!.blob)).get('project.json')
  const saved = JSON.parse(new TextDecoder().decode(bytes))
  expect(saved.redactionLayers).toBe(1)
  expect(saved.project.layers[0].redactions[0].layerState).toEqual({ hidden: true, locked: true })
  await page.reload()
  await page.getByRole('button', { name: '恢复草稿', exact: true }).click()
  await idle(page)
  await expect(row).toHaveAttribute('data-hidden', 'true')
  await page.keyboard.press('Control+e')
  await expect(page.locator('.notice')).toContainText('隐藏的打码层')
  await row.getByRole('button', { name: '解锁打码层' }).click()
  await row.getByRole('button', { name: '显示打码层' }).click()
  expect(PNG.sync.read(await download(page, 'Control+e')).data.equals(original)).toBe(true)
})

test('2E 一万块打码可跳转到最底层，跨页排序、超限拒绝和撤销仍选中同一层', async ({ page }) => {
  const redactions = Array.from({ length: 10_000 }, (_, i) => ({
    ...image.redactions![0],
    id: `r${i}`,
  }))
  const layer = { ...image, groupId: undefined, redactions }
  await openArchive(page, archive({ project: { ...legacy, layers: [layer] } }), 1)
  const jump = page.getByLabel('同名 的打码层范围')
  await expect(page.locator('[data-redaction]')).toHaveCount(100)
  await jump.selectOption('99')
  const row = page.locator('[data-redaction=r0]')
  await row.locator('.ps-name').click()
  await expect(row).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Control+d')
  await expect(page.locator('.notice')).toContainText('10,000')
  await expect(undo(page)).toBeDisabled()
  const boundary = page.locator('[data-redaction=r99]')
  await boundary.locator('.ps-name').click()
  await page.getByRole('button', { name: '上移一层', exact: true }).click()
  await expect(jump).toHaveValue('98')
  await expect(boundary).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Control+z')
  await expect(jump).toHaveValue('99')
  await expect(boundary).toHaveAttribute('data-active', 'true')
  await page.getByRole('button', { name: '返回来源' }).click()
  await page.keyboard.press('r')
  await page.getByLabel('绘制区域范围').selectOption('99')
  await page.locator('.ps-region-list .ps-name').last().click()
  await expect(row).toHaveAttribute('data-active', 'true')
  await expect(page.locator('.ps-region-list .ps-name')).toHaveCount(100)
})

test('2D V1 重存为 V2，跨窗口重开保留分组、同源打码和每个导出像素', async ({ page, browser }) => {
  await openArchive(page, archive(), 4)
  await expect(dirty(page)).toHaveCount(0)
  const pixels = await checkScene(page)
  const saved = await download(page, 'Control+Shift+s')
  checkV2(saved)
  await page.close()
  const fresh = await browser.newPage()
  try {
    await openArchive(fresh, saved, 4)
    expect((await checkScene(fresh)).equals(pixels)).toBe(true)
  } finally {
    await fresh.close()
  }
})

test('2D V1 草稿恢复不改原记录，编辑后 Worker 写 V2，重启后像素相同', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await idle(page)
  const record = {
    version: 1 as const,
    name: '旧稿.pixproj',
    savedAt: Date.now(),
    blob: [...archive()],
  }
  await snapshot(page, record)
  async function restore() {
    await page.reload()
    await page.getByRole('button', { name: '恢复草稿', exact: true }).click()
    await idle(page)
    await expect(dirty(page)).toBeVisible()
    await expect(page.locator('.ps-project bdi')).toHaveText(record.name)
    return checkScene(page)
  }
  const pixels = await restore()
  expect(await snapshot(page)).toEqual(record)
  checkV2(await download(page, 'Control+s'))
  await page.locator('[data-layer=stamp] .ps-name').click()
  await expect(active(page)).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout: 10000 })
  const draft = await snapshot(page)
  expect(draft).toMatchObject({ version: 2, name: record.name })
  checkV2(
    Uint8Array.from(draft!.blob),
    legacy.layers.map((l) => (l.id === 'stamp' ? { ...l, x: l.x + 1 } : l)),
  )
  const changed = PNG.sync.read(await download(page, 'Control+e')).data
  expect(changed.equals(pixels)).toBe(false)
  expect((await restore()).equals(changed)).toBe(true)
})

test('2D 错版、无效引用或模拟规范化超限不替换当前编辑、草稿和撤销重做', async ({ page }) => {
  await simulateManifestLimit(page)
  await openArchive(page, archive(), 4)
  await page.locator('[data-layer=a] .ps-name').click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout: 10000 })
  const draft = await snapshot(page)
  const before = await download(page, 'Control+e')
  for (const [buffer, error] of [
    [archive({ formatVersion: 4 }), '不支持此项目文件格式或版本'],
    [archive({ formatVersion: 3 }), '版本不匹配'],
    [archive({ formatVersion: 2 }), '版本不匹配'],
    [archive({ assets: [] }), '素材清单与图层引用不符'],
    [oversizedV2(), '清单条目大小'],
  ] as const) {
    page.once('dialog', (d) => d.accept())
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Control+o')
    await (
      await chooser
    ).setFiles({ name: '拒绝.pixproj', mimeType: 'application/zip', buffer: Buffer.from(buffer) })
    await expect(page.locator('.notice')).toContainText(error)
    await idle(page)
    await expect(active(page)).toHaveCount(2)
    await expect(dirty(page)).toBeVisible()
    await expect(page.locator('.ps-project bdi')).toHaveText('预算.pixproj')
    expect(await snapshot(page)).toEqual(draft)
  }
  expect((await download(page, 'Control+e')).equals(before)).toBe(true)
  await page.keyboard.press('Control+y')
  expect((await download(page, 'Control+e')).equals(before)).toBe(false)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(dirty(page)).toHaveCount(0)
  checkV2(await download(page, 'Control+s'))
})

test('2D 草稿包错版时恢复失败，可选择保留原记录', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await idle(page)
  const record = {
    version: 1 as const,
    name: null,
    savedAt: Date.now(),
    blob: [...archive({ formatVersion: 2 })],
  }
  await snapshot(page, record)
  await page.reload()
  await page.getByRole('button', { name: '恢复草稿', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('版本不匹配')
  await page.getByRole('button', { name: '保留草稿', exact: true }).click()
  await enterEditor(page)
  await idle(page)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  expect(await snapshot(page)).toEqual(record)
})
