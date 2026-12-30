import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
export const clear = [0, 0, 0, 0]
export const green = [0, 255, 0, 128]

export async function number(page: Page, name: string, value: number) {
  const input = field(page, name)
  await input.fill(String(value))
  await input.press('Enter')
  await expect(input).toHaveValue(String(value))
}

export async function seed(page: Page) {
  await page.goto('/')
  await enterEditor(page)
  await expect(page.locator('.operation')).toHaveCount(0)
  await number(page, '画布宽度', 320)
  await number(page, '画布高度', 160)
  const image = new PNG({ width: 128, height: 64 })
  // At half-size on the board these single-pixel stripes cannot survive a 1× intermediate.
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++)
      image.data.set(
        x >= 64 ? green : x % 2 ? [0, 0, 255, 255] : [255, 0, 0, 255],
        (y * 128 + x) * 4,
      )
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await opening
  ).setFiles({ name: 'stripes.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await number(page, '图片宽度', 64)
  await expect(field(page, '图片高度')).toHaveValue('32')
}

export async function settings(page: Page, format: 'PNG' | 'JPEG' | 'WebP' = 'PNG') {
  await button(page, `导出 ${format}`).click()
  await expect(page.getByRole('dialog', { name: '图片导出设置' })).toBeVisible()
}

export async function exportBoard(page: Page) {
  await settings(page)
  await button(page, '确认导出').click()
}

export async function download(
  page: Page,
  width: number,
  height: number,
  trigger = () => button(page, '确认导出').click(),
) {
  const next = page.waitForEvent('download')
  await trigger()
  const file = await next
  expect(file.suggestedFilename()).toMatch(/\.png$/i)
  const image = PNG.sync.read(await readFile(await file.path()))
  expect([image.width, image.height]).toEqual([width, height])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.operation')).toHaveCount(0)
  const at = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return [...image.data.subarray(i, i + 4)]
  }
  return { at, data: image.data }
}
