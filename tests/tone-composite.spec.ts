import { test, expect } from '@playwright/test'
import type { Layer, Project } from '../src/model'
import { PNG } from 'pngjs'

test('adjustments on cropped copies share the image but preserve independent pixels and opaque covers', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/tests/renderer.ts',
      samplerPath = '/src/sampler.ts'
    const { importLayer, renderPng } = (await import(path)) as typeof import('./renderer')
    const { createSampler } = (await import(samplerPath)) as typeof import('../src/sampler')
    const project: Project = { width: 192, height: 64, layers: [], version: 1 }
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 64
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 64, 64)
    ctx.fillStyle = '#804020'
    ctx.fillRect(64, 0, 64, 64)
    const blob = await new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b!)))
    const input = await importLayer(new File([blob], 'tone.png', { type: 'image/png' }), project, 0)
    const layer: Layer = {
      ...input,
      width: 64,
      x: 32,
      rotation: 90,
      flipX: true,
      mask: 'circle',
      crop: { x: 0.5, y: 0, width: 0.5, height: 1 },
      redactions: [
        {
          kind: 'rect',
          rect: { x: 0.6875, y: 0.375, width: 0.125, height: 0.25 },
          id: 'mask',
          effect: 'solid',
          strength: 10,
          brushSize: 10,
          color: '#123456',
        },
      ],
    }
    const sample = createSampler()
    const results = []
    for (const brightness of [-50, 50, 0]) {
      const adjusted = {
        ...layer,
        id: 'adjust',
        x: 96,
        adjustments: { brightness, contrast: 0, saturation: 0 },
      }
      const p = {
        ...project,
        layers: [layer, adjusted, { ...adjusted, id: 'half', x: 160, opacity: 0.5 }],
      }
      const read = sample.read(p, { x: 96, y: 51 })
      results.push({
        brightness,
        read,
        png: Array.from(new Uint8Array(await (await renderPng(p)).arrayBuffer())),
      })
    }
    sample.dispose()
    return results
  })
  for (const { brightness, read, png } of result) {
    const { data } = PNG.sync.read(Buffer.from(png))
    const at = (x: number, y: number) =>
      Array.from(data.subarray((192 * y + x) * 4, (192 * y + x) * 4 + 4))
    expect(at(32, 51)).toEqual([128, 64, 32, 255])
    expect(at(96, 51)).toEqual([128, 64, 32].map((c) => c * (1 + brightness / 100)).concat(255))
    expect(read?.hex).toBe('#' + Buffer.from(at(96, 51).slice(0, 3)).toString('hex').toUpperCase())
    expect(at(96, 32)).toEqual([18, 52, 86, 255])
    expect(at(65, 1)[3]).toBe(0)
    expect(Math.abs(at(160, 51)[3] - 128)).toBeLessThanOrEqual(1)
  }
})
