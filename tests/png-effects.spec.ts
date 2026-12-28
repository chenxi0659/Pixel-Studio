import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

test.beforeEach(async ({ page }) => {
  // No editor preview may warm the marker scratch canvas before the first export.
  await page.route('**/png-effects', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>PNG effects</title>' }),
  )
  await page.goto('/png-effects')
})

function pixel(image: PNG, x: number, y: number) {
  const i = (y * image.width + x) * 4
  return [...image.data.subarray(i, i + 4)]
}

test('odd margins never collect antialiased decoration from an adjacent frame', async ({
  page,
}) => {
  const results = await page.evaluate(async () => {
    const renderer = '/tests/renderer.ts'
    const { renderPng, importLayer } = (await import(renderer)) as typeof import('./renderer')
    const board = { version: 1 as const, width: 48, height: 48, layers: [] }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 16, 16)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)))
    const input = await importLayer(new File([blob], 'tile.png', { type: 'image/png' }), board, 0)
    const tile = { ...input, decoration: { borderWidth: 2, borderColor: '#0000ff' } }
    const output: number[][] = []
    for (const horizontal of [true, false]) {
      const width = horizontal ? 16 : 8
      const height = horizontal ? 8 : 16
      const area = { x: 16, y: 16, width, height }
      for (const region of [undefined, area]) {
        const { x, y } = region ?? { x: 0, y: 0 }
        const layers = horizontal
          ? [
              { ...tile, x: x + 8, y: y - 8 },
              { ...tile, x: x + 8, y: y + height + 8 },
            ]
          : [
              { ...tile, x: x - 8, y: y + 8 },
              { ...tile, x: x + width + 8, y: y + 8 },
            ]
        const doc = region ? board : { ...board, width, height }
        const image = await renderPng(
          { ...doc, layers },
          {
            width: horizontal ? 16 : 19,
            height: horizontal ? 19 : 16,
            fit: 'contain',
            region,
          },
        )
        output.push(Array.from(new Uint8Array(await image.arrayBuffer())))
      }
    }
    return output
  })
  for (const bytes of results)
    expect(PNG.sync.read(Buffer.from(bytes)).data.every((v) => v === 0)).toBe(true)
})

test('the first translucent 300 px marker has a round face and a centred label', async ({
  page,
}) => {
  const bytes = await page.evaluate(async () => {
    const renderer = '/tests/renderer.ts'
    const markers = '/src/marker.ts'
    const { renderPng } = (await import(renderer)) as typeof import('./renderer')
    const { makeMarker } = (await import(markers)) as typeof import('../src/marker')
    const marker = makeMarker({ diameter: 100, color: '#000000' }, 8, { x: 64, y: 64 })
    marker.opacity = 0.5
    const blob = await renderPng(
      { version: 1, width: 128, height: 128, layers: [marker] },
      { width: 384, height: 384 },
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  const image = PNG.sync.read(Buffer.from(bytes))
  expect([image.width, image.height]).toEqual([384, 384])
  for (const sign of [-1, 1]) {
    expect(pixel(image, 192 + sign * 120, 192 + sign * 120)[3]).toBe(0)
    expect(Math.abs(pixel(image, 192, 192 + sign * 140)[3] - 128)).toBeLessThanOrEqual(1)
    expect(Math.abs(pixel(image, 192 + sign * 140, 192)[3] - 128)).toBeLessThanOrEqual(1)
  }
  const rows = new Set<number>()
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i] > 200 && image.data[i + 3] > 120) rows.add(Math.floor(i / 4 / image.width))
  }
  expect(rows.size).toBeGreaterThan(100)
  expect(Math.abs((Math.min(...rows) + Math.max(...rows) + 1) / 2 - 192)).toBeLessThan(4)
})

test('a lost translucent marker surface stops encoding and is rebuilt for retry', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const renderer = '/tests/renderer.ts'
    const markers = '/src/marker.ts'
    const { renderImage } = (await import(renderer)) as typeof import('./renderer')
    const { makeMarker } = (await import(markers)) as typeof import('../src/marker')
    const marker = makeMarker({ diameter: 100, color: '#ff0000' }, 8, { x: 64, y: 64 })
    marker.opacity = 0.5
    const project = { version: 1 as const, width: 128, height: 128, layers: [marker] }
    const proto = CanvasRenderingContext2D.prototype
    const original = proto.isContextLost
    const encode = HTMLCanvasElement.prototype.toBlob
    let encodes = 0
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      encodes++
      encode.apply(this, args)
    }
    // Simulate loss after the first draw, then loss on acquisition. A lost surface
    // never recovers here; a successful retry needs a new scratch canvas.
    const lost = new Set<HTMLCanvasElement>()
    let draws = 0
    proto.isContextLost = function () {
      if (this.canvas.width === 200 && ++draws > 1 && lost.size < 2) lost.add(this.canvas)
      return lost.has(this.canvas) || original.call(this)
    }
    const errors = []
    for (const format of ['jpeg', 'webp'] as const) {
      try {
        await renderImage(project, { width: 128, height: 128, format })
      } catch (error) {
        errors.push(String(error))
      }
    }
    const retry = await renderImage(project)
    const bytes = Array.from(new Uint8Array(await retry.arrayBuffer()))
    return { errors, encodes, bytes }
  })
  expect(result.errors).toEqual([
    expect.stringContaining('序号标记缓冲已丢失'),
    expect.stringContaining('无法创建序号标记缓冲'),
  ])
  expect(result.encodes).toBe(1)
  expect(pixel(PNG.sync.read(Buffer.from(result.bytes)), 24, 64)).toEqual([255, 0, 0, 128])
})

async function shadow(
  page: Page,
  options: { y?: number; rotation?: number; shadowY?: number; shadowBlur?: number },
) {
  const bytes = await page.evaluate(
    async ({ y = 200, rotation = 0, shadowY = 0, shadowBlur = 4 }) => {
      const renderer = '/tests/renderer.ts'
      const { renderPng, importLayer, useEditor } = (await import(
        renderer
      )) as typeof import('./renderer')
      const project = { ...useEditor.getState().project, width: 256, height: 320 }
      const source = document.createElement('canvas')
      source.width = source.height = 96
      const blank = await new Promise<Blob>((resolve) => source.toBlob((blob) => resolve(blob!)))
      const layer = await importLayer(
        new File([blank], 'blank.png', { type: 'image/png' }),
        project,
        0,
      )
      layer.y = y
      layer.rotation = rotation
      layer.decoration = {
        radius: 48,
        shadow: true,
        shadowX: 0,
        shadowY,
        shadowBlur,
        shadowOpacity: 100,
        shadowColor: '#00ff00',
      }
      const region = { x: 64, y: 104, width: 128, height: 192 }
      const output = { width: 512, height: 192, region }
      const png = await renderPng({ ...project, layers: [layer] }, output)
      return Array.from(new Uint8Array(await png.arrayBuffer()))
    },
    options,
  )
  return PNG.sync.read(Buffer.from(bytes))
}

test('a shadow can enter the region while its frame is entirely outside', async ({ page }) => {
  // The frame ends at y=100. The offset moves its shadow 20 px into the region.
  const image = await shadow(page, { y: 52, shadowY: 24, shadowBlur: 0 })
  expect(pixel(image, 256, 12)).toEqual([0, 255, 0, 255])
  expect(pixel(image, 256, 24)[3]).toBe(0)
})

test('rotating a circular frame preserves shadow blur under 4:1 stretching', async ({ page }) => {
  const upright = await shadow(page, { rotation: 0 })
  const rotated = await shadow(page, { rotation: 45 })
  // The ellipse ends at y=144. Compare the falloff one device-space sigma (16 px) beyond it.
  const reference = pixel(upright, 256, 160)[3]
  expect(reference).toBeGreaterThan(10)
  expect(reference).toBeLessThan(90)
  expect(Math.abs(pixel(rotated, 256, 160)[3] - reference)).toBeLessThanOrEqual(4)
})
