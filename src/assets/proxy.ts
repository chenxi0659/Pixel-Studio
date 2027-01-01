import { previewPixelBudget } from '../memory'
import type { Layer } from '../model'

// Only plain photos in the interactive workspace may opt in. The projection
// includes the live object/group transform, viewport zoom and device scale.
export function canPreview(layer: Layer) {
  return (
    !!layer.assetId &&
    !layer.redactions?.length &&
    !layer.mask &&
    !layer.crop &&
    !layer.adjustments &&
    !layer.decoration
  )
}

type Request = {
  image: HTMLImageElement
  width: number
  height: number
  ready: () => void
  replacing?: boolean
}

const frame = new Map<HTMLImageElement, Request>()
const cache = new Map<HTMLImageElement, ImageBitmap>()
const failed = new WeakSet<HTMLImageElement>()
let pending = new Map<HTMLImageElement, Request>()
let pixels = 0
let decoding = false

function drop(image: HTMLImageElement) {
  const bitmap = cache.get(image)
  if (!bitmap) return
  cache.delete(image)
  pixels -= bitmap.width * bitmap.height
  bitmap.close()
}

function sameSize(a: Request | ImageBitmap, b: Request) {
  return a.width === b.width && a.height === b.height
}

// Only one resize in flight. The queue is replaced by each finished frame;
// an old decode must never resurrect an evicted or released source.
async function pump() {
  if (decoding) return
  decoding = true
  let lastPaint = performance.now()
  let redraw: (() => void) | undefined
  try {
    while (pending.size) {
      const request = pending.values().next().value!
      const { image, width, height } = request
      try {
        const bitmap = await createImageBitmap(image, {
          resizeWidth: width,
          resizeHeight: height,
          resizeQuality: 'high',
        })
        if (pending.get(image) !== request || !sameSize(bitmap, request)) {
          bitmap.close()
          if (pending.get(image) === request) failed.add(image)
          continue
        }
        cache.set(image, bitmap)
        redraw = request.ready
        pixels += width * height
      } catch {
        if (pending.get(image) === request) failed.add(image)
      } finally {
        if (pending.get(image) === request) {
          pending.delete(image)
          if (request.replacing && failed.has(image)) redraw = request.ready
        }
        // Avoid repainting all remaining full-resolution sources on every completion.
        if (!pending.size || performance.now() - lastPaint > 100) {
          lastPaint = performance.now()
          redraw?.()
          redraw = undefined
        }
      }
    }
  } finally {
    decoding = false
  }
}

// Collect every visible copy first. Small thumbnails use only their requested
// pixels; divide the remainder among the larger on-screen originals.
export function finishPreviewFrame() {
  const requests = [...frame.values()].sort((a, b) => a.width * a.height - b.width * b.height)
  const next = new Map<HTMLImageElement, Request>()
  const budget = previewPixelBudget()
  let available = budget
  let reserve = 0
  for (const [i, request] of requests.entries()) {
    const { image } = request
    const share = Math.floor(available / (requests.length - i))
    while (request.width * request.height > share && share > 0) {
      request.width = Math.max(1, Math.floor(request.width / 2))
      request.height = Math.max(1, Math.floor(request.height / 2))
    }
    if (!share) {
      drop(image)
      continue
    }
    const area = request.width * request.height
    available -= area
    const bitmap = cache.get(image)
    if (bitmap && sameSize(bitmap, request)) continue
    request.replacing = !!bitmap
    drop(image)
    const prior = pending.get(image)
    next.set(image, prior && sameSize(prior, request) ? prior : request)
    reserve += area
  }
  // Map order is recency. Never let an inactive history asset crowd out a
  // currently visible photo or count the pending raster twice.
  for (const image of cache.keys()) {
    if (pixels + reserve <= budget) break
    if (!frame.has(image)) drop(image)
  }
  frame.clear()
  pending = next
  if (pending.size) void pump()
}

export function previewSource(
  image: HTMLImageElement,
  layer: Layer,
  ctx: CanvasRenderingContext2D,
  ready: () => void,
) {
  const { naturalWidth: w, naturalHeight: h } = image
  if (
    !canPreview(layer) ||
    w * h < 2_000_000 ||
    Math.min(w, h) < 64 ||
    typeof createImageBitmap !== 'function' ||
    failed.has(image)
  )
    return image
  const { a, b, c, d } = ctx.getTransform()
  const projection = Math.max(
    (Math.hypot(a, b) * layer.width) / w,
    (Math.hypot(c, d) * layer.height) / h,
  )
  if (!(projection > 0 && projection <= 0.4)) return image
  // Quantize in powers of two with a sampling margin and a tiny icon floor.
  let divisor = 2
  while (projection * divisor * 2 * 1.5 <= 1 && Math.max(w, h) / divisor >= 128) divisor *= 2
  const width = Math.max(1, Math.floor(w / divisor))
  const height = Math.max(1, Math.floor(h / divisor))
  const existing = frame.get(image)
  if (!existing || existing.width < width || existing.height < height)
    frame.set(image, { image, width, height, ready })
  const bitmap = cache.get(image)
  if (!bitmap) return image
  cache.delete(image)
  cache.set(image, bitmap)
  return bitmap
}

export function releaseProxy(image: HTMLImageElement) {
  frame.delete(image)
  pending.delete(image)
  failed.delete(image)
  drop(image)
}
