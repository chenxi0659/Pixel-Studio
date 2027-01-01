import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { normalizeAdjustments } from '../src/adjustments'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, Project } from '../src/model'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { createTextLayer } from '../src/text'
import {
  openArchive,
  openAtLimit,
  simulateManifestLimit,
  TEST_MANIFEST_BYTES,
} from './budget-project'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const board = (...layers: Layer[]): Project => ({ version: 1, width: 640, height: 480, layers })

async function checkClean(page: Page) {
  await expect(page.locator('.notice')).toContainText('清单条目大小')
  await expect(page.locator('header').getByText('未保存', { exact: true })).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await expect(page.locator('.draft-status')).toBeEmpty()
  await page.locator('.notice').click()
}

async function photoProject(page: Page, changes: Partial<Layer> = {}) {
  const png = new PNG({ width: 240, height: 160 })
  png.data.fill(Buffer.from([25, 80, 160, 255]))
  const bytes = PNG.sync.write(png)
  const id = createHash('sha256').update(bytes).digest('hex')
  const file = new File([Uint8Array.from(bytes)], '原图.png', { type: 'image/png' })
  const image: Layer = {
    id: 'photo',
    assetId: id,
    name: '原图',
    x: 320,
    y: 240,
    width: 240,
    height: 160,
    visible: true,
    rotation: 0,
    opacity: 1,
    redactions: [
      {
        id: 'old',
        kind: 'rect',
        rect: { x: 0, y: 0, width: 0.2, height: 0.2 },
        effect: 'solid',
        strength: 16,
        brushSize: 40,
        color: '#111111',
      },
    ],
    ...changes,
  }
  await openAtLimit(page, { project: board(image), files: [{ id, file }] })
  await page.locator('.ps-name', { hasText: '原图' }).click()
}

test('真实项目清单超过 4 MiB 仍可打开、改名和保存', async ({ page }) => {
  const hidden = createTextLayer(0, 100, 100)
  hidden.visible = false
  hidden.text.content = 'x'.repeat(TEST_MANIFEST_BYTES + 1)
  const layer = { ...createTextLayer(1, 320, 240), name: '标题' }
  const project = board(hidden, layer)
  const manifest = Buffer.from(
    JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets: [] }),
  )
  await openArchive(page, encodeArchive(new Map([['project.json', manifest]])), 2)
  await page.locator('.ps-name', { hasText: /^标题$/ }).dblclick()
  const rename = page.getByLabel('图层名称')
  await rename.fill('新版标题')
  await rename.press('Enter')
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeEnabled()
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const saved = decodeArchive(await readFile(await (await saving).path())).get('project.json')!
  expect(saved.byteLength).toBeGreaterThan(TEST_MANIFEST_BYTES)
  const result = JSON.parse(new TextDecoder().decode(saved))
  expect(result.project.layers[1].name).toBe('新版标题')
  expect(result.project.layers[0].text.content === hidden.text.content).toBe(true)
})

test('2B 图层重命名超限恢复原名，等长替换后可保存临界大小的项目', async ({ page }) => {
  const layer = { ...createTextLayer(1, 320, 240), name: '字' }
  await openAtLimit(page, { project: board(layer), files: [] })
  const row = page.locator('.ps-name', { hasText: /^字$/ })
  const rename = page.getByLabel('图层名称')
  await row.dblclick()
  await rename.fill('字x')
  await rename.press('Enter')
  await checkClean(page)
  await expect(row).toHaveText('字')
  await row.dblclick()
  await rename.fill('文')
  await rename.press('Enter')
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const archive = decodeArchive(await readFile(await (await saving).path()))
  const manifest = archive.get('project.json')!
  expect(manifest.byteLength).toBe(TEST_MANIFEST_BYTES)
  const { project }: { project: Project } = JSON.parse(new TextDecoder().decode(manifest))
  expect(project.layers[1].name).toBe('文')
})

test('2B 输字超限后仍可继续，撤销只需一步，草稿恢复最后合法内容', async ({ page }) => {
  const text = createTextLayer(1, 320, 240)
  await openAtLimit(page, { project: board(text), files: [] }, 64)
  await page.locator('.ps-name', { hasText: text.name }).click()
  const input = page.getByLabel('文字内容')
  await input.fill('第一段')
  await input.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 2))
  await page.keyboard.insertText('超'.repeat(100))
  await expect(page.locator('.notice')).toContainText('清单条目大小')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('第一段')
  await page.keyboard.insertText('二')
  await expect(input).toHaveValue('第二段')
  await input.fill('最后一段')
  await input.blur()
  await page.keyboard.press('Control+z')
  await expect(input).toHaveValue(text.text.content)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await page.keyboard.press('Control+y')
  await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout: 10000 })
  const context = page.context()
  await page.close()
  const restored = await context.newPage()
  await restored.goto('/')
  await button(restored, '恢复草稿').click()
  await restored.locator('.ps-name', { hasText: text.name }).click()
  await expect(restored.getByLabel('文字内容')).toHaveValue('最后一段')
})

test('2B 亮度拖动超限后仍可拖回合法值，取消或松手只处理本次预览', async ({ page }) => {
  await photoProject(page, { adjustments: normalizeAdjustments({ brightness: 1 }) })
  await button(page, '调整').click()
  const slider = page.getByLabel('亮度滑块', { exact: true })
  const field = page.getByLabel('亮度', { exact: true })
  const box = (await slider.boundingBox())!
  const move = (offset: number) =>
    page.mouse.move(box.x + box.width / 2 + offset, box.y + box.height / 2)
  for (const cancel of [true, false]) {
    await move(0)
    await page.mouse.down()
    await move(2)
    const first = await field.inputValue()
    expect(Number(first)).toBeGreaterThan(1)
    await move(box.width * 0.35)
    await expect(page.locator('.notice')).toContainText('清单条目大小')
    await expect(slider).toHaveValue(first)
    await expect(field).toHaveValue(first)
    await move(4)
    const last = await field.inputValue()
    expect(Number(last)).toBeGreaterThan(Number(first))
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
    if (!cancel) {
      await expect(field).toHaveValue(last)
      await page.keyboard.press('Control+z')
    }
    await expect(slider).toHaveValue('1')
    await checkClean(page)
  }
})

test('2B 紧凑 V1 重新保存超限，拒绝剪切不写引用，批量删除后能再保存', async ({ page }) => {
  const hidden = createTextLayer(0, 100, 100)
  hidden.visible = false
  const markers = Array.from({ length: 32 }, (_, i) => ({
    ...makeMarker(defaultMarker, i + 1, { x: 1e8, y: 1e8 }),
    visible: false,
  }))
  const layer = makeMarker(defaultMarker, 33, { x: 320, y: 240 })
  const project = board(hidden, ...markers, layer)
  const compact = () =>
    Buffer.from(
      JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets: [] }).replaceAll(
        ':100000000',
        ':1e8',
      ),
    )
  hidden.text.content += 'x'.repeat(TEST_MANIFEST_BYTES - compact().length)
  await simulateManifestLimit(page)
  await openArchive(
    page,
    encodeArchive(new Map([['project.json', compact()]])),
    project.layers.length,
  )
  await page.getByText('序号 33', { exact: true }).click()
  const token = await page.evaluate(() => {
    const clipboardData = new DataTransfer()
    window.dispatchEvent(new ClipboardEvent('cut', { clipboardData, cancelable: true }))
    return clipboardData.getData('text/plain')
  })
  await expect(page.locator('.notice')).toContainText(/无法剪切.*清单条目大小/)
  expect(token).toBe('')
  await checkClean(page)
  await expect(page.locator('[data-layer][data-active=true] .ps-name span')).toHaveText('序号 33')
  await page.getByText('序号 30', { exact: true }).click({ modifiers: ['Shift'] })
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-layer]')).toHaveCount(project.layers.length - 4)
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const archive = decodeArchive(await readFile(await (await saving).path()))
  expect(archive.get('project.json')!.byteLength).toBeLessThan(TEST_MANIFEST_BYTES)
})

test('2B 超限滑块回到原值，应用裁剪失败保留裁剪框和比例', async ({ page }) => {
  await photoProject(page)
  await button(page, '调整').click()
  const slider = page.getByLabel('亮度滑块', { exact: true })
  await slider.press('ArrowRight')
  await checkClean(page)
  await expect(slider).toHaveValue('0')
  await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('0')
  await page.keyboard.press('c')
  await button(page, '1:1').click()
  await button(page, '应用裁剪').click()
  await checkClean(page)
  await expect(button(page, '1:1')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '取消').click()
  await expect(button(page, '调整')).toHaveAttribute('aria-pressed', 'true')
})

test('2B 打码区域超限不改变原区域，导出像素与有效遮挡相符', async ({ page }) => {
  await photoProject(page)
  await page.keyboard.press('r')
  const original = page.locator('.ps-privacy .ps-name')
  await original.click()
  const box = (await page.locator('.upper-canvas').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x - 24, y - 24)
  await page.mouse.down()
  await page.mouse.move(x + 24, y + 24, { steps: 4 })
  await page.mouse.up()
  await checkClean(page)
  await expect(original).toHaveCount(1)
  await expect(original).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  const download = page.waitForEvent('download')
  await page.keyboard.press('Control+e')
  const png = PNG.sync.read(await readFile(await (await download).path()))
  const rgba = (x: number, y: number) => {
    const offset = (png.width * y + x) * 4
    return Array.from(png.data.subarray(offset, offset + 4))
  }
  expect(rgba(212, 172)).toEqual([17, 17, 17, 255])
  expect(rgba(320, 240)).toEqual([25, 80, 160, 255])
})
