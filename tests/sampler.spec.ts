import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import type { Layer, Project } from '../src/model'
import { enterEditor } from './enterEditor'

test('all 256 alpha levels match decoded PNG across sampler tile boundaries', async ({ page }) => {
  await page.goto('/')
  const { samples, bytes } = await page.evaluate(async () => {
    const samplerPath = '/src/sampler.ts',
      encoderPath = '/src/export/image.ts'
    const { createSampler } = (await import(samplerPath)) as typeof import('../src/sampler')
    const { renderImage } = (await import(encoderPath)) as typeof import('../src/export/image')
    const layers: Layer[] = Array.from({ length: 256 }, (_, i) => ({
      id: String(i),
      name: String(i),
      visible: true,
      x: i + 0.5,
      y: 0.5,
      width: 1,
      height: 1,
      annotation: { kind: 'rect', strokeWidth: 1, color: '#a954f3', fill: null },
      rotation: 0,
      opacity: i / 255,
    }))
    const project: Project = { version: 1, width: 256, height: 1, layers }
    const sampler = createSampler()
    try {
      const samples = layers.map((l) => sampler.read(project, l))
      return {
        samples,
        bytes: Array.from(new Uint8Array(await (await renderImage(project)).arrayBuffer())),
      }
    } finally {
      sampler.dispose()
    }
  })
  const { data } = PNG.sync.read(Buffer.from(bytes))
  expect(samples[255]?.hex).toBe('#A954F3')
  expect(samples[0]?.alpha).toBe(0)
  for (const [x, pixel] of samples.entries()) {
    expect(pixel).toEqual({
      x,
      y: 0,
      hex:
        '#' +
        data
          .subarray(4 * x, 4 * x + 3)
          .toString('hex')
          .toUpperCase(),
      alpha: data[4 * x + 3],
    })
  }
})

test.describe('fractional device scale', () => {
  test.use({ viewport: { width: 921, height: 621 }, deviceScaleFactor: 1.5 })
  test('an odd CSS viewport does not shift the centre to the preceding pixel', async ({ page }) => {
    await page.goto('/')
    await enterEditor(page)
    await page.locator('.upper-canvas').waitFor()
    await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
    await page.keyboard.press('1')
    await page.keyboard.press('i')
    const box = await page.locator('.upper-canvas').boundingBox()
    if (!box) throw Error('Missing canvas')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.locator('.ps-pixel').last()).toContainText('X 960 · Y 540')
    await expect(page.getByLabel('已取 Alpha', { exact: true })).toHaveText('0')
    await page.getByLabel('已取颜色', { exact: true }).press('Escape')
    await expect(page.getByRole('button', { name: '选择 (V)', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
