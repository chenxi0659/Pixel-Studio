import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { defaultMarker, makeMarker } from '../src/marker'
import { decodeArchive } from '../src/project/archive'
import { parseManifest } from '../src/project/manifest'
import { openArchive, openAtLimit } from './budget-project'
import { enterEditor } from './enterEditor'
import { button, clear, download, field, number, settings } from './png-helpers'

async function library(page: Page) {
  await button(page, '素材库').click()
  const dialog = page.getByRole('dialog', { name: '素材库', exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

async function insertFilm(page: Page) {
  await button(page, '预览 胶片边框').click()
  await button(page, '插入画布').click()
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
})

test('5A 本机服务不可达时仍可解码原创图案，搜索插入后一步撤销、重做', async ({ page, context }) => {
  await page.goto('/')
  await enterEditor(page)
  await context.setOffline(true)
  try {
    expect(await page.evaluate(() => navigator.onLine)).toBe(false)
    const dialog = await library(page)
    await expect(dialog.getByRole('alert')).toContainText('部分内置素材包未能加载')
    await field(page, '素材来源').selectOption({ label: '原创图案' })
    const cards = dialog.getByRole('button', { name: /^预览 / })
    await expect(cards).toHaveCount(16)
    const images = cards.locator('img')
    await expect(images).toHaveCount(16)
    await expect
      .poll(() =>
        images.evaluateAll(
          (items: HTMLImageElement[]) =>
            items.filter((img) => img.complete && img.naturalWidth > 0).length,
        ),
      )
      .toBe(16)
    await field(page, '搜索素材').fill('胶片边框')
    await expect(cards).toHaveCount(1)
    const preview = dialog.getByRole('img', { name: '胶片边框', exact: true })
    await expect(preview).toBeVisible()
    await preview.evaluate((image: HTMLImageElement) => image.decode())
    await insertFilm(page)
    await expect(dialog).toBeHidden()
    const rows = page.locator('[data-layer]')
    await expect(rows).toHaveCount(1)
    const id = await rows.getAttribute('data-layer')
    await expect(button(page, '胶片边框.png')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Control+z')
    await expect(rows).toHaveCount(0)
    await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
    await page.keyboard.press('Control+y')
    await expect(rows).toHaveAttribute('data-layer', id!)
    await expect(button(page, '胶片边框.png')).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, '重做 (Ctrl+Y)')).toBeDisabled()
  } finally {
    await context.setOffline(false)
  }
})

test('5A 竖向小画板按宽度等比缩小相框并居中', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await number(page, '画布宽度', 240)
  await number(page, '画布高度', 320)
  const dialog = await library(page)
  await insertFilm(page)
  await expect(dialog).toBeHidden()
  await expect(field(page, '图片宽度')).toHaveValue('240')
  await expect(field(page, '图片高度')).toHaveValue('180')
  await expect(field(page, '位置 X')).toHaveValue('120')
  await expect(field(page, '位置 Y')).toHaveValue('160')
})

test('5A 重复插入保留两个图层和一份原图，新页重开后 4× 导出保留原像素与胶片透孔', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await enterEditor(page)
  await number(page, '画布宽度', 600)
  await number(page, '画布高度', 600)
  for (let i = 0; i < 2; i++) {
    const dialog = await library(page)
    await insertFilm(page)
    await expect(dialog).toBeHidden()
    await expect(page.locator('[data-layer]')).toHaveCount(i + 1)
  }
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const bytes = await readFile(await (await saving).path())
  const entries = decodeArchive(bytes)
  const { project, assets } = parseManifest(entries.get('project.json')!)
  expect(assets.size).toBe(1)
  const [id] = assets.keys()
  expect([...entries.keys()].filter((key) => key.startsWith('assets/'))).toEqual([`assets/${id}`])
  const source = PNG.sync.read(Buffer.from(entries.get(`assets/${id}`)!))
  expect([source.width, source.height]).toEqual([1920, 1440])
  expect(project.layers).toHaveLength(2)
  expect(project.layers[0].id).not.toBe(project.layers[1].id)
  for (const layer of project.layers) {
    expect(layer).toMatchObject({
      assetId: id,
      name: '胶片边框.png',
      x: 300,
      y: 300,
      width: 480,
      height: 360,
    })
  }

  await page.close()
  const reopened = await context.newPage()
  await openArchive(reopened, bytes, 2)
  await expect(button(reopened, '撤销 (Ctrl+Z)')).toBeDisabled()
  const layers = button(reopened, '胶片边框.png')
  await expect(layers).toHaveCount(2)
  await layers.first().click()
  await settings(reopened)
  await button(reopened, '选中对象').click()
  await button(reopened, '4×').click()
  const { data, at } = await download(reopened, source.width, source.height)
  expect(at(960, 720)).toEqual(clear)
  for (const y of [19, 341]) {
    for (let x = 24; x < 480; x += 48) {
      expect(at(x * 4, y * 4)).toEqual(clear)
      expect(at((x - 16) * 4, y * 4)[3]).toBe(255)
    }
  }
  // Canvas can round RGB at partially transparent edges. Compare all alpha and opaque RGB.
  const mismatch = source.data.findIndex((value, i) => {
    const alpha = source.data[i - (i % 4) + 3]
    return (i % 4 === 3 || alpha === 255) && value !== data[i]
  })
  expect(mismatch, '4× 导出与归档原图首次不同的字节').toBe(-1)
})

test('5A 清单超限在素材库内提示，保留选中图层、撤销和重做', async ({ page }) => {
  const marker = makeMarker(defaultMarker, 1, { x: 200, y: 200 })
  await openAtLimit(page, {
    project: { version: 2, width: 600, height: 600, layers: [marker] },
    files: [],
  })
  const selected = button(page, '序号 1')
  await selected.click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Control+z')
  const x = field(page, '位置 X')
  await expect(x).toHaveValue('201')
  const dialog = await library(page)
  await insertFilm(page)
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByRole('alert')).toContainText('清单条目大小')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await expect(x).toHaveValue('201')
  await page.keyboard.press('Control+y')
  await expect(x).toHaveValue('202')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(x).toHaveValue('200')
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})
