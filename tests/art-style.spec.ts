import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { ArtFrame, ProjectV2 } from '../src/model'
import { packProject } from '../src/project/pack'
import { openArchive } from './budget-project'
import { button, clear, download, field, number, settings } from './png-helpers'

const blue = [10, 20, 210, 255]
const paper = [255, 225, 180, 255]

async function archive() {
  const image = new PNG({ width: 40, height: 40 })
  image.data.fill(Buffer.from(blue))
  const bytes = PNG.sync.write(image)
  const assetId = createHash('sha256').update(bytes).digest('hex')
  const frames: ArtFrame[] = ['instant', 'film', 'torn']
  const project: ProjectV2 = {
    version: 2,
    width: 400,
    height: 240,
    layers: frames.map((artFrame, i) => ({
      id: artFrame,
      name: artFrame,
      assetId,
      x: 70 + 130 * i,
      y: 120,
      width: 80,
      height: 80,
      rotation: 0,
      opacity: 1,
      visible: true,
      decoration: {
        artFrame,
        padding: 20,
        background: 'solid',
        backgroundColor: '#ffe1b4',
        ...(i === 2 && { tape: true }),
      },
    })),
  }
  const file = new File([Uint8Array.from(bytes)], '原图.png', { type: 'image/png' })
  return packProject({ project, files: [{ id: assetId, file }] })
}

async function state(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, view, dirty, canUndo } = useEditor.getState()
    return { project, view, dirty, canUndo }
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
  await openArchive(page, await archive(), 3)
  await button(page, '实际像素 (1)').click()
})

test('4B 拍立得宽底、胶片透孔、撕纸及胶带：画布、取色、1× 和 4× 原图导出', async ({ page }) => {
  const points: [number, number, number[]][] = [
    [70, 120, blue],
    [70, 175, paper],
    [70, 65, clear],
    [26, 120, paper],
    [18, 120, clear],
    [200, 120, blue],
    [150, 120, clear],
    [250, 120, clear],
    [250, 132, paper],
    [330, 120, blue],
    [330, 163, paper],
    [330, 182, clear],
  ]
  const original = await download(page, 400, 240, () => page.keyboard.press('Control+e'))
  await settings(page)
  await button(page, '4×').click()
  const large = await download(page, 1600, 960)
  for (const [x, y, expected] of points) {
    expect(original.at(x, y), `1× ${x},${y}`).toEqual(expected)
    expect(large.at(4 * x + 2, 4 * y + 2), `4× ${x},${y}`).toEqual(expected)
  }
  // Paper is jagged, stable across repaints and has more samples at higher resolution.
  for (const [scale, png] of [
    [1, original],
    [4, large],
  ] as const) {
    const depths = Array.from({ length: 76 * scale }, (_, dx) => {
      for (let y = 180 * scale; y >= 160 * scale; y--)
        if (png.at(292 * scale + dx, y)[3] > 127) return y
      return 0
    })
    expect(Math.min(...depths)).toBeGreaterThan(164 * scale)
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(3 * scale)
    const tape = png.at(330 * scale, 70 * scale)
    expect(tape[3]).toBeGreaterThan(195)
    expect(tape[2]).toBeLessThan(paper[2])
  }
  const samples = points.filter(([, , rgba]) => rgba !== clear)
  const { view } = await state(page)
  const live = await page.locator('canvas.lower-canvas').evaluate(
    (canvas: HTMLCanvasElement, { samples, view }) => {
      const ctx = canvas.getContext('2d')!
      return samples.map(([x, y]) =>
        Array.from(
          ctx.getImageData(
            (view.x + x * view.zoom) * devicePixelRatio,
            (view.y + y * view.zoom) * devicePixelRatio,
            1,
            1,
          ).data,
        ),
      )
    },
    { samples, view },
  )
  expect(live).toEqual(samples.map(([, , rgba]) => rgba))
  points.push([330, 70, original.at(330, 70)])
  const picked = await page.evaluate(async (points) => {
    const path = '/tests/renderer.ts',
      module = '/src/sampler.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { createSampler }: typeof import('../src/sampler') = await import(module)
    const sampler = createSampler()
    try {
      return points.map(([x, y]) => sampler.read(useEditor.getState().project, { x, y }))
    } finally {
      sampler.dispose()
    }
  }, points)
  expect(picked).toEqual(
    points.map(([x, y, rgba]) => ({
      x,
      y,
      hex: '#' + Buffer.from(rgba.slice(0, 3)).toString('hex').toUpperCase(),
      alpha: rgba[3],
    })),
  )
})

test('4B 透明背景保留纸胶带，选中导出包含胶带，半透明仅合成一次，重置可撤销', async ({ page }) => {
  await button(page, 'torn').click()
  await button(page, '装饰').click()
  await button(page, '透明').click()
  await settings(page)
  await button(page, '选中对象').click()
  const { at } = await download(page, 120, 120)
  expect(at(60, 10)[3]).toBeGreaterThan(190)
  expect(at(60, 60)).toEqual(blue)
  expect(at(60, 104)).toEqual(clear)
  await button(page, '纯色').click()
  await button(page, '变换').click()
  await number(page, '不透明度', 50)
  const half = await download(page, 400, 240, () =>
    page.locator('header').getByText('导出 PNG').click(),
  )
  for (const y of [120, 163, 70]) expect(half.at(330, y)[3]).toBeLessThanOrEqual(128)
  expect(half.at(330, 120)[3]).toBeGreaterThanOrEqual(127)
  await button(page, '装饰').click()
  const prior = await state(page)
  await button(page, '重置装饰').click()
  expect((await state(page)).project.layers[2].decoration).toBeUndefined()
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual(prior)
})

test('4B 窄窗应用配方与重新排列可分步撤销，项目重开保留实际风格和输出', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await page.keyboard.press('Control+a')
  await button(page, '艺术拼贴').click()
  const before = await state(page)
  await button(page, '撕纸').click()
  const apply = button(page, '应用风格')
  await field(page, '重叠程度').fill('101')
  await expect(apply).toBeDisabled()
  await expect(button(page, '重新排列')).toBeDisabled()
  await number(page, '重叠程度', 80)
  await number(page, '大小差异', 60)
  expect(await state(page)).toEqual(before)
  await apply.focus()
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  const styled = await state(page)
  for (const layer of styled.project.layers)
    expect(layer.decoration).toMatchObject({ artFrame: 'torn', tape: true, shadow: true })
  await button(page, '重心构图').click()
  await button(page, '重新排列').click()
  const moved = await state(page)
  expect(moved.project).not.toEqual(styled.project)
  for (const layer of moved.project.layers)
    expect(layer.decoration).toEqual(
      styled.project.layers.find((l) => l.id === layer.id)?.decoration,
    )
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual(styled)
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual(before)
  await page.keyboard.press('Control+y')
  await page.keyboard.press('Control+y')
  const png = () => download(page, 400, 240, () => page.keyboard.press('Control+e'))
  const rendered = await png()
  const saved = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const bytes = await readFile(await (await saved).path())
  await openArchive(page, bytes, 3)
  expect((await state(page)).project).toEqual(moved.project)
  expect((await png()).data.equals(rendered.data)).toBe(true)
})
