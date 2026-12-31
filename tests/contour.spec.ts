import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { button, clear, download, exportBoard, field, number } from './png-helpers'

const color = (i: number) => [40 + i * 9, 73, 185, 255]

async function arrange(page: Page, count: number, mode: string) {
  await page.goto('/')
  await enterEditor(page)
  const files = Array.from({ length: count }, (_, i) => {
    const png = new PNG({ width: 64, height: 64 })
    for (let j = 0; j < png.data.length; j += 4) png.data.set(color(i), j)
    return { name: 'tile-' + i + '.png', mimeType: 'image/png', buffer: PNG.sync.write(png) }
  })
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await chooser).setFiles(files)
  await expect(page.locator('[data-layer]')).toHaveCount(count)
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await button(page, '自动拼图').click()
  await button(page, mode).click()
  await expect(button(page, mode)).toHaveAttribute('aria-pressed', 'true')
  await number(page, '拼图尺寸', 64)
  await number(page, '拼图间距', 8)
  await number(page, '拼图留白', 12)
  await expect(field(page, '画布适应拼图')).toBeChecked()
  const before = await project(page)
  return before
}

function project(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor } = (await import(path)) as typeof import('./renderer')
    return useEditor.getState().project
  })
}

for (const mode of ['爱心轮廓', '星形轮廓']) {
  test(mode + ' 适配画布、导出所有独立图片并一步撤销', async ({ page }) => {
    const before = await arrange(page, 20, mode)
    const preview = page.getByRole('img', { name: mode + '点位预览' })
    await expect(preview).toBeVisible()
    await expect(preview.locator('circle')).toHaveCount(20)
    await button(page, '应用拼图').click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const { width, height, layers } = await project(page)
    expect(layers.map((l) => l.id)).toEqual(before.layers.map((l) => l.id))
    const xs = layers.map((l) => l.x)
    const ys = layers.map((l) => l.y)
    for (const margin of [
      Math.min(...xs),
      Math.min(...ys),
      width - Math.max(...xs),
      height - Math.max(...ys),
    ]) {
      expect(Math.abs(margin - 44)).toBeLessThanOrEqual(1)
    }
    const { at } = await download(page, width, height, () => exportBoard(page))
    expect(at(Math.floor(width / 2), Math.floor(height / 2))).toEqual(clear)
    layers.forEach(({ x, y }, i) => expect(at(Math.floor(x), Math.floor(y))).toEqual(color(i)))
    await page.keyboard.press('Control+z')
    expect(await project(page)).toEqual(before)
    await page.keyboard.press('Control+y')
    await button(page, 'tile-3.png').click()
    await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(1)
    await expect(field(page, '图片宽度')).toHaveValue('64')
  })

  test(mode + ' 图片数量不足时提示且不增加撤销记录', async ({ page }) => {
    const before = await arrange(page, 3, mode)
    const minimum = mode === '爱心轮廓' ? 8 : 10
    await expect(page.getByText(mode + '至少需 ' + minimum + ' 张图片，已选 3 张。')).toBeVisible()
    await expect(button(page, '应用拼图')).toBeDisabled()
    expect(await project(page)).toEqual(before)
    await page.keyboard.press('Control+z')
    await expect(page.locator('[data-layer]')).toHaveCount(0)
  })
}
