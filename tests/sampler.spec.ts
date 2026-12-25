import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import type { Layer, Project } from '../src/model'

test('all 256 alpha levels match decoded PNG across sampler tile boundaries', async ({ page }) => {
  await page.goto('/')
  const { samples, bytes } = await page.evaluate(async () => {
    const samplerPath = '/src/sampler.ts',
      encoderPath = '/src/export/png.ts'
    const { createSampler } = (await import(samplerPath)) as typeof import('../src/sampler')
    const { renderPng } = (await import(encoderPath)) as typeof import('../src/export/png')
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
        bytes: Array.from(new Uint8Array(await (await renderPng(project)).arrayBuffer())),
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
