import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { PNG } from 'pngjs'
import { decodeArchive } from '../src/project/archive.ts'

const projectName = 'autosave-a.pixproj'
const samples = [
  { name: '熊猫', query: '🐼', pack: 'emoji', id: 'emoji-1f43c' },
  { name: '影院宽银幕相框', pack: 'atelier', id: 'atelier-withicons-retro-film' },
  { name: '赛博朋克 · 涂鸦板', pack: 'collage', id: 'collage-kit-cyberpunk-02833768dc0d69' },
]

// Compare the packaged viewer with the reviewed checkout, including the whole license text.
async function source(pack, file) {
  return readFile(new URL(`../public/materials/${pack}/${file}`, import.meta.url))
}

export async function verifyMaterials(page, saved, saveDialog, readOutput) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const rows = page.locator('[data-layer]')
  const library = page.getByRole('dialog', { name: '素材库', exact: true })
  const external = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (/^https?:$/.test(url.protocol) && !['tauri.localhost', 'ipc.localhost'].includes(url.host))
      external.push(url.host)
  })
  await page.context().setOffline(true)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)

  async function open() {
    await button('素材库').click()
    await expect(library.getByRole('status')).toHaveText('2973 项素材')
    await expect(library).toContainText('可商用、可再分发，无需署名')
  }

  if (saved) {
    await button(projectName).click()
    await expect(rows).toHaveCount(samples.length)
    for (const name of saved.names) await expect(button(name)).toBeVisible()
    await expect(button('撤销 (Ctrl+Z)')).toBeDisabled()
    await open()
    await button('我的收藏').click()
    await expect(button('预览 熊猫')).toHaveAttribute('aria-pressed', 'true')
    await button('插入画布').click()
    await expect(rows).toHaveCount(samples.length + 1)
    await page.keyboard.press('Control+z')
    await expect(rows).toHaveCount(samples.length)
    await expect(button('撤销 (Ctrl+Z)')).toBeDisabled()
    expect(saved.bytes.equals(await readOutput(projectName))).toBe(true)
    expect(external).toEqual([])
    return
  }

  const expected = []
  for (const { name, query, pack, id } of samples) {
    const records = JSON.parse((await source(pack, 'index.json')).toString('utf8'))
    const item = records.find((entry) => entry.id === id)
    const filename = name + (item.file.endsWith('.svg') ? '.png' : '.webp')
    await open()
    await page.getByLabel('搜索素材', { exact: true }).fill(query ?? name)
    await button('预览 ' + name).click()
    const size = await library.getByRole('img', { name, exact: true }).evaluate(async (img) => {
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, 128, 128)
      const pixels = ctx.getImageData(0, 0, 128, 128).data
      if (!pixels.some((value, i) => i % 4 === 3 && value)) throw Error('Empty preview')
      return [img.naturalWidth, img.naturalHeight]
    })
    await expect(library).toContainText(item.author + ' · ' + item.license)
    await expect(library).toContainText(item.notice)
    await library.getByText('来源与许可原文').click()
    await expect(library).toContainText(item.source)
    await expect(library.locator('pre')).toHaveText(
      (await source(pack, item.evidence)).toString('utf8'),
    )
    if (query) {
      await button('收藏素材').click()
      await expect(button('取消收藏')).toBeVisible()
    }
    await button('插入画布').click()
    await expect(button(filename)).toBeVisible()
    await page.keyboard.press('Control+z')
    await expect(rows).toHaveCount(expected.length)
    await page.keyboard.press('Control+y')
    await expect(button(filename)).toBeVisible()
    expected.push({ filename, size, pack, file: item.file })
  }

  await page.keyboard.press('Control+s')
  await saveDialog(projectName)
  await expect(page.locator('header')).toContainText(projectName, { timeout: 25000 })
  await expect(page.locator('.operation')).toHaveCount(0)
  const bytes = await readOutput(projectName)
  const entries = decodeArchive(bytes)
  const { project } = JSON.parse(Buffer.from(entries.get('project.json')).toString('utf8'))
  const names = expected.map(({ filename }) => filename)
  expect(project.layers.map((layer) => layer.name)).toEqual(names)
  expect(entries.size).toBe(samples.length + 1)
  for (const [index, { file, pack, size }] of expected.entries()) {
    const layer = project.layers[index]
    const original = Buffer.from(entries.get('assets/' + layer.assetId))
    if (file.endsWith('.svg')) {
      const png = PNG.sync.read(original)
      expect([png.width, png.height]).toEqual(size)
      expect(png.data.some((value, i) => i % 4 === 3 && value)).toBe(true)
      if (pack === 'atelier')
        expect(png.data[((png.height / 2) * png.width + png.width / 2) * 4 + 3]).toBe(0)
    } else expect(original.equals(await source(pack, file))).toBe(true)
  }
  expect(external).toEqual([])
  return { bytes, names }
}
