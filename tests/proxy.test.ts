import { afterEach, expect, it, vi } from 'vitest'
import { finishPreviewFrame, previewSource, releaseProxy } from '../src/assets/proxy'
import type { Layer } from '../src/model'

const layer: Layer = {
  id: 'a',
  assetId: 'source',
  name: 'Photo',
  width: 400,
  height: 200,
  x: 0,
  y: 0,
  opacity: 1,
  visible: true,
  rotation: 0,
}
function image() {
  return { naturalWidth: 4000, naturalHeight: 2000 } as HTMLImageElement
}
function context(scale = 1) {
  return { getTransform: () => ({ a: 0, b: scale, c: -scale, d: 0 }) } as CanvasRenderingContext2D
}
const bitmap = (width = 1000, height = 500) => ({ width, height, close: vi.fn() })
afterEach(() => vi.unstubAllGlobals())

it('shares one downsample across copies, switches to original at high zoom, releases once', async () => {
  const source = image(),
    result = bitmap(),
    ready = vi.fn()
  const decode = vi.fn().mockResolvedValue(result)
  vi.stubGlobal('createImageBitmap', decode)
  expect(previewSource(source, layer, context(), ready)).toBe(source)
  finishPreviewFrame()
  await Promise.resolve()
  expect(ready).toHaveBeenCalledOnce()
  expect(previewSource(source, { ...layer, id: 'b' }, context(), ready)).toBe(result)
  expect(previewSource(source, layer, context(5), ready)).toBe(source)
  expect(decode).toHaveBeenCalledExactlyOnceWith(source, {
    resizeWidth: 1000,
    resizeHeight: 500,
    resizeQuality: 'high',
  })
  releaseProxy(source)
  releaseProxy(source)
  expect(result.close).toHaveBeenCalledOnce()
})

it('bypasses modified photos, tiny sources and magnification', () => {
  const decode = vi.fn(),
    source = image(),
    ready = vi.fn()
  vi.stubGlobal('createImageBitmap', decode)
  const variants: Partial<Layer>[] = [
    { redactions: [{} as NonNullable<Layer['redactions']>[number]] },
    { crop: { x: 0, y: 0, width: 1, height: 1 } },
    { mask: 'rect' },
    { adjustments: {} },
    { decoration: {} },
    { height: 850 },
  ]
  for (const changes of variants)
    expect(previewSource(source, { ...layer, ...changes }, context(), ready)).toBe(source)
  const tiny = { naturalWidth: 1000, naturalHeight: 1000 } as HTMLImageElement
  expect(previewSource(tiny, layer, context(0.1), ready)).toBe(tiny)
  finishPreviewFrame()
  expect(decode).not.toHaveBeenCalled()
})

it('cancels queued work and closes a late decode without a redraw', async () => {
  const active = image(),
    queued = image(),
    result = bitmap(),
    ready = vi.fn()
  const decode = vi.fn().mockResolvedValue(result)
  vi.stubGlobal('createImageBitmap', decode)
  previewSource(active, layer, context(), ready)
  previewSource(queued, layer, context(), ready)
  finishPreviewFrame()
  releaseProxy(active)
  releaseProxy(queued)
  await Promise.resolve()
  expect(decode).toHaveBeenCalledOnce()
  expect(ready).not.toHaveBeenCalled()
  expect(result.close).toHaveBeenCalledOnce()
})

it('falls back to the original after decoder failure without retrying every frame', async () => {
  const source = image(),
    ready = vi.fn()
  const decode = vi.fn().mockRejectedValue(new Error('unsupported'))
  vi.stubGlobal('createImageBitmap', decode)
  previewSource(source, layer, context(), ready)
  finishPreviewFrame()
  await Promise.resolve()
  expect(previewSource(source, layer, context(), ready)).toBe(source)
  finishPreviewFrame()
  expect(decode).toHaveBeenCalledOnce()
  expect(ready).not.toHaveBeenCalled()
  releaseProxy(source)
})

it('redraws from the original if a replacement tier fails', async () => {
  const source = image(),
    ready = vi.fn(),
    old = bitmap()
  const decode = vi.fn().mockResolvedValueOnce(old).mockRejectedValueOnce(new Error('unsupported'))
  vi.stubGlobal('createImageBitmap', decode)
  previewSource(source, layer, context(), ready)
  finishPreviewFrame()
  await Promise.resolve()
  expect(previewSource(source, layer, context(2), ready)).toBe(old)
  finishPreviewFrame()
  await Promise.resolve()
  expect(ready).toHaveBeenCalledTimes(2)
  expect(old.close).toHaveBeenCalledOnce()
  expect(previewSource(source, layer, context(2), ready)).toBe(source)
  releaseProxy(source)
})

it('picks the largest visible copy and releases a stale tier after zooming', async () => {
  const source = image(),
    ready = vi.fn(),
    small = bitmap(250, 125),
    large = bitmap(2000, 1000)
  const decode = vi.fn().mockResolvedValueOnce(small).mockResolvedValueOnce(large)
  vi.stubGlobal('createImageBitmap', decode)
  previewSource(source, layer, context(0.25), ready)
  finishPreviewFrame()
  await Promise.resolve()
  expect(previewSource(source, layer, context(0.25), ready)).toBe(small)
  previewSource(source, layer, context(2), ready)
  previewSource(source, layer, context(0.25), ready)
  finishPreviewFrame()
  await Promise.resolve()
  expect(small.close).toHaveBeenCalledOnce()
  expect(previewSource(source, layer, context(2), ready)).toBe(large)
  expect(decode).toHaveBeenCalledTimes(2)
  releaseProxy(source)
  expect(large.close).toHaveBeenCalledOnce()
})

it('shrinks the active set under pressure and evicts least recent off-screen originals', async () => {
  vi.stubGlobal('navigator', { deviceMemory: 1 })
  const ready = vi.fn(),
    photos = [image(), image(), image()]
  const bitmaps: ReturnType<typeof bitmap>[] = []
  const decode = vi.fn(
    async (_source: HTMLImageElement, { resizeWidth, resizeHeight }: ImageBitmapOptions) => {
      const b = bitmap(resizeWidth, resizeHeight)
      bitmaps.push(b)
      return b
    },
  )
  vi.stubGlobal('createImageBitmap', decode)
  const draw = async (...indices: number[]) => {
    for (const i of indices) previewSource(photos[i], layer, context(2), ready)
    finishPreviewFrame()
    for (let i = 0; i < indices.length; i++) await Promise.resolve()
  }
  await draw(0, 1)
  expect(bitmaps.map((b) => b.width)).toEqual([2000, 2000])
  await draw(0)
  await draw(2)
  expect(bitmaps[0].close).not.toHaveBeenCalled()
  expect(bitmaps[1].close).toHaveBeenCalledOnce()
  await draw(0, 1, 2)
  const live = () => bitmaps.filter((b) => !b.close.mock.calls.length)
  expect(live()).toHaveLength(3)
  expect(live().reduce((sum, b) => sum + b.width * b.height, 0)).toBeLessThanOrEqual(4_000_000)
  const calls = decode.mock.calls.length
  await draw(0, 1, 2)
  expect(decode).toHaveBeenCalledTimes(calls)
  photos.forEach(releaseProxy)
  expect(live()).toHaveLength(0)
})

it('discards a pending resize when a new frame changes its tier', async () => {
  const source = image(),
    ready = vi.fn(),
    old = bitmap(),
    current = bitmap(250, 125)
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockResolvedValueOnce(old).mockResolvedValueOnce(current),
  )
  previewSource(source, layer, context(), ready)
  finishPreviewFrame()
  previewSource(source, layer, context(0.25), ready)
  finishPreviewFrame()
  await Promise.resolve()
  await Promise.resolve()
  expect(old.close).toHaveBeenCalledOnce()
  expect(ready).toHaveBeenCalledOnce()
  expect(previewSource(source, layer, context(0.25), ready)).toBe(current)
  releaseProxy(source)
})
