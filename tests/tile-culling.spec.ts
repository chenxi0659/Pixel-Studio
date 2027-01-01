import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import type { Project } from '../src/model'

test('分块导出只处理相交的调色图片，保留非等比区域内旋转图片的跨块像素', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const module = '/tests/renderer.ts'
    const { importLayer, renderImage } = (await import(module)) as typeof import('./renderer')
    const project: Project = { version: 1, width: 10000, height: 1500, layers: [] }
    const region = { x: 333, y: 211, width: 9000, height: 1000 }
    const source = new OffscreenCanvas(16, 42)
    const ctx = source.getContext('2d')!
    // One more than the 12-entry filter cache. A full traversal on each tile
    // evicts every source just before it would have been reused.
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = `rgb(${10 + i * 5}, 30, 40)`
      ctx.fillRect(0, 0, source.width, source.height)
      const file = new File([await source.convertToBlob()], i + '.png', { type: 'image/png' })
      project.layers.push({
        ...(await importLayer(file, project, i)),
        x: region.x + (i === 2 ? 1900 : 350 + i * 680),
        y: region.y + 500,
        width: 160,
        height: 420,
        rotation: i === 2 ? 90 : 0,
        adjustments: { brightness: 100 },
      })
    }
    const original = CanvasRenderingContext2D.prototype.drawImage
    let draws = 0
    CanvasRenderingContext2D.prototype.drawImage = new Proxy(original, {
      apply(target, context, args) {
        if (args[0] instanceof HTMLImageElement) draws++
        return Reflect.apply(target, context, args)
      },
    })
    try {
      const file = await renderImage(project, { width: 18000, height: 1000, region })
      return { draws, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) }
    } finally {
      CanvasRenderingContext2D.prototype.drawImage = original
    }
  })
  const { width, height, data } = PNG.sync.read(Buffer.from(result.bytes))
  expect([width, height]).toEqual([18000, 1000])
  function pixel(x: number, y: number) {
    const offset = (y * width + x) * 4
    return [...data.subarray(offset, offset + 4)]
  }
  for (let i = 0; i < 13; i++)
    expect(pixel(i === 2 ? 3800 : 700 + i * 1360, 500)).toEqual([20 + i * 10, 60, 80, 255])
  // Rotation carries the source beyond its unrotated bounds into column two.
  for (const x of [4095, 4096]) {
    for (const y of [463, 464, 521, 522]) expect(pixel(x, y)).toEqual([40, 60, 80, 255])
    expect(pixel(x, 580)).toEqual([0, 0, 0, 0])
  }
  expect(result.draws).toBeGreaterThanOrEqual(13)
  expect(result.draws).toBeLessThan(13 * 12)
})
