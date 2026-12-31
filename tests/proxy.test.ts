import { afterEach, expect, it, vi } from 'vitest'
import { previewSource, releaseProxy } from '../src/assets/proxy'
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
const bitmap = () => ({ width: 1000, height: 500, close: vi.fn() })
afterEach(() => vi.unstubAllGlobals())

it('shares one downsample across copies, switches to original at high zoom, releases once', async () => {
  const source = image(),
    result = bitmap(),
    ready = vi.fn()
  const decode = vi.fn().mockResolvedValue(result)
  vi.stubGlobal('createImageBitmap', decode)
  expect(previewSource(source, layer, context(), ready)).toBe(source)
  await Promise.resolve()
  expect(ready).toHaveBeenCalledOnce()
  expect(previewSource(source, { ...layer, id: 'b' }, context(), ready)).toBe(result)
  expect(previewSource(source, layer, context(2), ready)).toBe(source)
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
    { height: 350 },
  ]
  for (const changes of variants)
    expect(previewSource(source, { ...layer, ...changes }, context(), ready)).toBe(source)
  const tiny = { naturalWidth: 1000, naturalHeight: 1000 } as HTMLImageElement
  expect(previewSource(tiny, layer, context(0.1), ready)).toBe(tiny)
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
  await Promise.resolve()
  expect(previewSource(source, layer, context(), ready)).toBe(source)
  expect(decode).toHaveBeenCalledOnce()
  expect(ready).not.toHaveBeenCalled()
  releaseProxy(source)
})
