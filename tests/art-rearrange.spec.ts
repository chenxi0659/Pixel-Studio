import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { openArchive } from './budget-project'
import { enterEditor } from './enterEditor'
import { button, download, field, number } from './png-helpers'

const colors = {
  '红.png': [100, 10, 20, 255],
  '绿.png': [0, 255, 0, 255],
  '蓝.png': [10, 20, 100, 255],
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
  await page.goto('/')
  await enterEditor(page)
  await number(page, '画布宽度', 400)
  await number(page, '画布高度', 400)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await chooser
  ).setFiles(
    Object.entries(colors).map(([name, pixel]) => {
      const image = new PNG({ width: 40, height: 40 })
      for (let i = 0; i < image.data.length; i += 4) image.data.set(pixel, i)
      return { name, mimeType: 'image/png', buffer: PNG.sync.write(image) }
    }),
  )
  await expect(page.locator('[data-layer]')).toHaveCount(3)
  await expect(page.locator('.operation')).toHaveCount(0)
  await button(page, '实际像素 (1)').click()
})

async function state(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, selectedIds, canRedo, view } = useEditor.getState()
    return { project, selectedIds, canRedo, view }
  })
}

async function checkPixels(page: Page, samples: [number, number, number[]][]) {
  const { view } = await state(page)
  await expect
    .poll(() =>
      page.locator('canvas.lower-canvas').evaluate(
        (canvas: HTMLCanvasElement, { view, samples }) => {
          const ctx = canvas.getContext('2d')!
          return samples.map(([x, y]) => {
            const u = (view.x + x * view.zoom) * devicePixelRatio
            const v = (view.y + y * view.zoom) * devicePixelRatio
            return Array.from(ctx.getImageData(u, v, 1, 1).data)
          })
        },
        { view, samples },
      ),
    )
    .toEqual(samples.map(([, , pixel]) => pixel))
  const png = await download(page, 400, 400, () => page.keyboard.press('Control+e'))
  for (const [x, y, pixel] of samples) expect(png.at(x, y)).toEqual(pixel)
}

test('4A 堆叠后画布、PNG 和重开项目都保留调色、描边及中间未选图层', async ({ page }) => {
  await button(page, '绿.png').click()
  await number(page, '位置 X', 24)
  await number(page, '位置 Y', 24)
  for (const name of ['红.png', '蓝.png']) {
    await button(page, name).click()
    await button(page, '调整').click()
    await number(page, '曝光', 100)
    await button(page, '装饰').click()
    await number(page, '描边宽度', 12)
  }
  await button(page, '红.png').click({ modifiers: ['Control'] })
  const before = await state(page)
  await button(page, '艺术拼贴').click()
  await expect(button(page, '散落堆叠')).toHaveAttribute('aria-pressed', 'true')
  await number(page, '最大倾角', 0)
  await number(page, '散落范围', 0)
  expect(await state(page)).toEqual(before)
  await button(page, '重新排列').click()
  const after = await state(page)
  expect(after.view).toEqual(before.view)
  expect(after.selectedIds).toEqual(before.selectedIds)
  const [bottom, middle, top] = after.project.layers
  expect(middle).toEqual(before.project.layers[1])
  for (const layer of [bottom, top]) {
    const source = before.project.layers.find((l) => l.id === layer.id)
    expect(layer).toEqual({
      ...source,
      x: 200,
      y: 200,
      width: layer.width,
      height: layer.width,
      rotation: 0,
    })
  }
  const samples: [number, number, number[]][] = [
    [24, 24, colors['绿.png']],
    [200, 200, top.name === '红.png' ? [200, 20, 40, 255] : [20, 40, 200, 255]],
    [Math.floor(200 + top.width / 2) - 6, 200, [255, 255, 255, 255]],
  ]
  await checkPixels(page, samples)
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual({ ...before, canRedo: true })
  await page.keyboard.press('Control+y')
  expect(await state(page)).toEqual(after)
  const saved = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const bytes = await readFile(await (await saved).path())
  await expect(page.locator('.operation')).toHaveCount(0)
  await openArchive(page, bytes, 3)
  expect((await state(page)).project).toEqual(JSON.parse(JSON.stringify(after.project)))
  await checkPixels(page, samples)
})

test('4A 窄窗输入、重心构图与长按 Enter 只提交一次，重复重排可逐步撤销', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await page.keyboard.press('Control+a')
  const before = await state(page)
  await button(page, '艺术拼贴').press('Space')
  await button(page, '重心构图').press('Enter')
  const apply = button(page, '重新排列')
  for (const bad of ['', '-1', '46', '1.5']) {
    await field(page, '最大倾角').fill(bad)
    await expect(apply).toBeDisabled()
    await expect(page.getByRole('alert')).toContainText('0–45')
  }
  await number(page, '最大倾角', 0)
  await number(page, '散落范围', 100)
  await page.keyboard.press('Tab')
  await expect(apply).toBeFocused()
  await expect(apply).toBeInViewport()
  expect(await state(page)).toEqual(before)
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  const first = await state(page)
  const [hero, ...others] = first.project.layers
  expect(hero).toMatchObject({ x: 200, y: 200, rotation: 0 })
  for (const layer of others) expect(layer.width).toBeLessThan(hero.width / 2)
  await checkPixels(
    page,
    first.project.layers.map((l) => [
      Math.floor(l.x),
      Math.floor(l.y),
      colors[l.name as keyof typeof colors],
    ]),
  )
  await button(page, '散落堆叠').click()
  await apply.click()
  expect((await state(page)).project).not.toEqual(first.project)
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual({ ...first, canRedo: true })
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual({ ...before, canRedo: true })
})

test('4A 无法容纳装饰时保留重做，含组合或锁定图片时不显示入口', async ({ page }) => {
  await button(page, '装饰').click()
  await number(page, '描边宽度', 8)
  await number(page, '外边距', 240)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await expect(button(page, '艺术拼贴')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  const prior = await state(page)
  await button(page, '艺术拼贴').click()
  await button(page, '重新排列').click()
  await expect(page.locator('.notice')).toContainText('画板无法容纳图片及装饰')
  expect(await state(page)).toEqual(prior)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('组合成员')).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await page.locator('[data-layer]').filter({ hasText: '红.png' }).getByLabel('锁定图层').click()
  await button(page, '绿.png').click()
  await button(page, '红.png').click({ modifiers: ['Control'] })
  await expect(button(page, '艺术拼贴')).toHaveCount(0)
  await expect(page.getByText('选择包含锁定图层，请先解锁。')).toBeVisible()
})
