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

async function previewPoints(page: Page, mode: string) {
  const preview = page.getByRole('img', { name: mode + '点位预览' })
  await expect(preview).toBeVisible()
  const circles = preview.locator('circle')
  await expect(circles).toHaveCount(20)
  return circles.evaluateAll((nodes) =>
    nodes.map((c) => ({
      x: Number(c.getAttribute('cx')),
      y: Number(c.getAttribute('cy')),
    })),
  )
}

async function verifyLayout(page: Page, mode: string, before: Awaited<ReturnType<typeof project>>) {
  const points = await previewPoints(page, mode)
  expect(await project(page)).toEqual(before)
  await button(page, '应用拼图').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  const { width, height, layers } = await project(page)
  expect(layers.map((l) => l.id)).toEqual(before.layers.map((l) => l.id))
  const { at } = await download(page, width, height, () => exportBoard(page))
  layers.forEach(({ x, y }, i) => {
    // 12 px margin, half of each 64 px tile, 8 px gap.
    expect(x).toBeCloseTo(44 + points[i].x * 72, 3)
    expect(y).toBeCloseTo(44 + points[i].y * 72, 3)
    expect(at(Math.floor(x), Math.floor(y))).toEqual(color(i))
  })
  await page.keyboard.press('Control+z')
  expect(await project(page)).toEqual(before)
  return { at, width, height, layers }
}

test('字符轮廓切换 8 到 B，保留上下孔洞并按预览导出', async ({ page }) => {
  const before = await arrange(page, 20, '字符轮廓')
  const glyph = field(page, '轮廓字符')
  await expect(glyph).toHaveValue('8')
  const eight = await previewPoints(page, '字符轮廓')
  await glyph.selectOption('B')
  await expect(glyph).toHaveValue('B')
  expect(await previewPoints(page, '字符轮廓')).not.toEqual(eight)
  const { at, width, height, layers } = await verifyLayout(page, '字符轮廓', before)
  for (const t of [0.25, 0.75]) {
    const y = Math.floor(height * t)
    expect(at(Math.floor(width / 2), y)).toEqual(clear)
    for (const side of [-1, 1]) {
      expect(
        layers.some((l) => (l.x - width / 2) * side > 0 && Math.abs(l.y - y) < height / 5),
      ).toBe(true)
    }
  }
  expect(
    layers.some(
      (l) => Math.abs(l.x - width / 2) < width / 4 && Math.abs(l.y - height / 2) < height / 10,
    ),
  ).toBe(true)
})

async function vertex(page: Page, u: number, v: number) {
  const drawing = field(page, '绘制轮廓')
  await drawing.scrollIntoViewIfNeeded()
  const { width, height } = await drawing.evaluate((el) => {
    const { width, height } = el.getBoundingClientRect()
    return { width, height }
  })
  await drawing.click({ position: { x: width * u, y: height * v } })
}

test('自定义矩形自动闭合，所有照片位于外框且中间透明', async ({ page }) => {
  const before = await arrange(page, 20, '自定义轮廓')
  const apply = button(page, '应用拼图')
  await expect(apply).toBeDisabled()
  await vertex(page, 0.2, 0.2)
  await vertex(page, 0.8, 0.2)
  await expect(apply).toBeDisabled()
  await vertex(page, 0.8, 0.8)
  await expect(apply).toBeEnabled()
  await vertex(page, 0.2, 0.8)
  const { at, width, height, layers } = await verifyLayout(page, '自定义轮廓', before)
  expect(at(Math.floor(width / 2), Math.floor(height / 2))).toEqual(clear)
  for (const { x, y } of layers) {
    expect(Math.abs(Math.min(x, y, width - x, height - y) - 44)).toBeLessThanOrEqual(1)
  }
})

test('顶点多于图片时禁止提交，撤回上点可恢复三角形', async ({ page }) => {
  const before = await arrange(page, 3, '自定义轮廓')
  await vertex(page, 0.2, 0.2)
  await vertex(page, 0.8, 0.2)
  await vertex(page, 0.8, 0.8)
  await expect(button(page, '应用拼图')).toBeEnabled()
  await vertex(page, 0.2, 0.8)
  await expect(button(page, '应用拼图')).toBeDisabled()
  await button(page, '撤回上点').click()
  await expect(button(page, '应用拼图')).toBeEnabled()
  await expect(page.getByRole('img', { name: '自定义轮廓点位预览' }).locator('circle')).toHaveCount(
    3,
  )
  expect(await project(page)).toEqual(before)
})

test('自定义轮廓交叉时禁止提交，绘制不占用文档历史', async ({ page }) => {
  const before = await arrange(page, 20, '自定义轮廓')
  await vertex(page, 0.2, 0.2)
  await vertex(page, 0.8, 0.8)
  await vertex(page, 0.2, 0.8)
  await expect(button(page, '应用拼图')).toBeEnabled()
  await vertex(page, 0.8, 0.2)
  await expect(button(page, '应用拼图')).toBeDisabled()
  await expect(page.getByText(/交叉|自交/)).toBeVisible()
  expect(await project(page)).toEqual(before)
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
})
