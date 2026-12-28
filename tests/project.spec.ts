import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { decodeArchive } from '../src/project/archive'

const title = 'Pixel Studio.pixproj'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })
const idle = (page: Page) => expect(page.locator('.operation')).toHaveCount(0)
const layers = (page: Page) => page.locator('[data-layer]')

async function seed(page: Page, name = '样图.png') {
  await page.goto('/')
  const image = new PNG({ width: 240, height: 128 })
  for (let i = 0; i < image.data.length; i += 4) image.data.set([80, 120, 160, 255], i)
  const buffer = PNG.sync.write(image)
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await opening).setFiles({ name, mimeType: 'image/png', buffer })
  await expect(layers(page)).toHaveCount(1)
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  return buffer
}

async function number(page: Page, name: string, value: number) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.press('Enter')
  await expect(input).toHaveValue(String(value))
  await input.blur()
}

async function menu(page: Page, name: string) {
  await button(page, '文件').click()
  await page.getByRole('menuitem', { name: new RegExp(name) }).click()
}

async function save(page: Page, shortcut?: string) {
  const pending = await dirty(page).count()
  const originalTitle = await page.locator('.ps-project bdi').innerText()
  const next = page.waitForEvent('download')
  if (shortcut) await page.keyboard.press(shortcut)
  else await menu(page, '保存项目')
  const download = await next
  expect(download.suggestedFilename()).toBe(title)
  await idle(page)
  await expect(page.locator('.notice')).toContainText('已发起项目下载，请确认文件已保存')
  await expect(dirty(page)).toHaveCount(pending)
  await expect(page.locator('.ps-project bdi')).toHaveText(originalTitle)
  return readFile(await download.path())
}

async function png(page: Page) {
  const next = page.waitForEvent('download')
  await page.locator('header').getByText('导出 PNG').click()
  const result = PNG.sync.read(await readFile(await (await next).path()))
  expect([result.width, result.height]).toEqual([1920, 1080])
  await idle(page)
  return result.data
}

test('a saved archive alone restores editable text, redacted copies, effects and exact PNG pixels', async ({
  page,
  context,
}) => {
  const source = await seed(page)
  await button(page, '实际像素 (1)').click()
  await expect(field(page, '缩放比例')).toHaveText('100%')
  const box = await page.locator('canvas.upper-canvas').boundingBox()
  if (!box) throw Error('No surface')
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.keyboard.press('r')
  await expect(button(page, '纯色遮挡')).toBeVisible()
  await page.mouse.move(x - 32, y - 20)
  await page.mouse.down()
  await page.mouse.move(x + 32, y + 20, { steps: 5 })
  await page.mouse.up()
  await button(page, '完成').click()
  await button(page, '装饰').click()
  await number(page, '圆角', 22)
  await number(page, '描边宽度', 6)
  await page.keyboard.press('Control+d')
  await expect(layers(page)).toHaveCount(2)
  await button(page, '变换').click()
  await number(page, '位置 X', 1260)
  await number(page, '位置 Y', 540)
  await button(page, '调整').click()
  await number(page, '亮度', -50)
  await button(page, '添加文字 (T)').click()
  const text = '像素 Studio'
  await field(page, '文字内容').fill(text)
  await field(page, '文字内容').blur()
  const before = await png(page)
  const at = (x: number) =>
    Array.from(before.subarray((540 * 1920 + x) * 4, (540 * 1920 + x + 1) * 4))
  expect(at(1260)).toEqual([17, 17, 17, 255])
  expect(at(1320)).toEqual([40, 60, 80, 255])
  expect(at(1377)).toEqual([255, 255, 255, 255])
  const buffer = await save(page)
  // V1 uses uncompressed ZIP entries. Copies reference the same embedded original.
  expect(buffer.indexOf(source)).toBeGreaterThan(0)
  expect(buffer.indexOf(source)).toBe(buffer.lastIndexOf(source))
  await page.close()
  const fresh = await context.newPage()
  await fresh.goto('/')
  await expect(layers(fresh)).toHaveCount(0)
  const opening = fresh.waitForEvent('filechooser')
  await menu(fresh, '打开项目')
  await (await opening).setFiles({ name: '恢复.pixproj', mimeType: 'application/zip', buffer })
  await expect(layers(fresh)).toHaveCount(3)
  await idle(fresh)
  await expect(fresh.locator('header').getByText('恢复.pixproj')).toBeVisible()
  await expect(dirty(fresh)).toHaveCount(0)
  await expect(button(fresh, '撤销 (Ctrl+Z)')).toBeDisabled()
  await expect(field(fresh, '已打码')).toHaveCount(2)
  expect((await png(fresh)).equals(before)).toBe(true)
  await layers(fresh).nth(1).locator('.ps-name').click()
  await button(fresh, '调整').click()
  await expect(field(fresh, '亮度')).toHaveValue('-50')
  await button(fresh, '装饰').click()
  await expect(field(fresh, '圆角')).toHaveValue('22')
  await layers(fresh).first().locator('.ps-name').click()
  await expect(field(fresh, '文字内容')).toHaveValue(text)
  await field(fresh, '文字内容').fill('重新编辑')
  await field(fresh, '文字内容').blur()
  await expect(dirty(fresh)).toBeVisible()
  expect((await png(fresh)).equals(before)).toBe(false)
  await fresh.keyboard.press('Control+z')
  await expect(dirty(fresh)).toHaveCount(0)
  expect((await png(fresh)).equals(before)).toBe(true)
})

test('save-as keeps the opened project’s asset filename when image bytes are already cached', async ({
  page,
  context,
}) => {
  const donor = await context.newPage()
  const shared = await seed(donor, 'B.png')
  const buffer = await save(donor, 'Control+s')
  await donor.close()
  const cached = await seed(page, 'private-A.png')
  expect(cached.equals(shared)).toBe(true)
  await save(page, 'Control+s')
  page.once('dialog', (d) => d.accept())
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (await opening).setFiles({ name: 'B.pixproj', mimeType: 'application/zip', buffer })
  await expect(layers(page).locator('.ps-name')).toHaveText('B.png')
  await idle(page)
  const saved = await save(page, 'Control+Shift+s')
  const manifest = new TextDecoder().decode(decodeArchive(saved).get('project.json'))
  expect(JSON.parse(manifest)).toMatchObject({ assets: [{ name: 'B.png' }] })
  expect(manifest).not.toContain('private-A.png')
})

test('browser downloads keep edits dirty and preserve the opened checkpoint for undo', async ({
  page,
}) => {
  await seed(page)
  const buffer = await save(page, 'Control+s')
  await expect(dirty(page)).toBeVisible()
  page.once('dialog', (d) => d.accept())
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (await opening).setFiles({ name: '基准.pixproj', mimeType: 'application/zip', buffer })
  await expect(dirty(page)).toHaveCount(0)
  await idle(page)
  await layers(page).first().locator('.ps-name').click()
  await number(page, '位置 X', 700)
  await expect(dirty(page)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(dirty(page)).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(dirty(page)).toBeVisible()
  await save(page, 'Control+Shift+s')
  await expect(dirty(page)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(dirty(page)).toHaveCount(0)
  await expect(field(page, '位置 X')).toHaveValue('960')
  await page.keyboard.press('Control+y')
  await expect(dirty(page)).toBeVisible()
  await expect(field(page, '位置 X')).toHaveValue('700')
})

test.describe('browser refuses downloads', () => {
  test.use({ acceptDownloads: false })
  test('a blocked download cannot mark edits saved', async ({ page }) => {
    await seed(page)
    const next = page.waitForEvent('download')
    await page.keyboard.press('Control+s')
    const download = await next
    await expect(download.path()).rejects.toThrow(/acceptDownloads/)
    await idle(page)
    await expect(page.locator('.notice')).toContainText('已发起项目下载，请确认文件已保存')
    await expect(dirty(page)).toBeVisible()
    await expect(layers(page)).toHaveCount(1)
  })
})

test('declining replacement, cancelling the chooser and a corrupt archive keep edits and history', async ({
  page,
}) => {
  const source = await seed(page)
  const buffer = await save(page, 'Control+s')
  await number(page, '位置 X', 720)
  const before = await png(page)
  const confirmation = page.waitForEvent('dialog').then(async (d) => {
    await d.dismiss()
    return d.message()
  })
  await page.keyboard.press('Control+o')
  expect(await confirmation).toContain('未保存')
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  for (const cancel of [true, false]) {
    page.once('dialog', (d) => d.accept())
    const opening = page.waitForEvent('filechooser')
    await page.keyboard.press('Control+o')
    const chooser = await opening
    if (cancel) await chooser.element().dispatchEvent('cancel')
    else {
      const index = buffer.indexOf(source)
      expect(index).toBeGreaterThan(0)
      buffer[index + 16] ^= 1
      await chooser.setFiles({ name: '损坏.pixproj', mimeType: 'application/zip', buffer })
      await expect(page.locator('.notice')).toContainText('校验失败')
    }
    await idle(page)
    await expect(page.locator('.ps-project bdi')).toHaveText('未命名项目')
    await expect(dirty(page)).toBeVisible()
    await expect(field(page, '位置 X')).toHaveValue('720')
    expect((await png(page)).equals(before)).toBe(true)
  }
  await page.keyboard.press('Control+z')
  await expect(dirty(page)).toBeVisible()
  await expect(field(page, '位置 X')).toHaveValue('960')
})
