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

type Entry = {
  bitmap?: ImageBitmap
  ready?: () => void
}

// A decoded asset is shared by its copies, clipboard and history. A single 1/4
// decimation costs <= 1/16 of the original pixel budget, never a pyramid per zoom.
const entries = new WeakMap<HTMLImageElement, Entry>()
const queue = new Map<HTMLImageElement, Entry>()
const limit = 8_000_000
let pixels = 0
let decoding = false

async function pump() {
  if (decoding) return
  decoding = true
  try {
    for (const [image, entry] of queue) {
      queue.delete(image)
      const width = Math.floor(image.naturalWidth / 4)
      const height = Math.floor(image.naturalHeight / 4)
      try {
        if (pixels + width * height > limit) continue
        const bitmap = await createImageBitmap(image, {
          resizeWidth: width,
          resizeHeight: height,
          resizeQuality: 'high',
        })
        if (entries.get(image) !== entry || bitmap.width !== width || bitmap.height !== height) {
          bitmap.close()
          continue
        }
        entry.bitmap = bitmap
        pixels += width * height
        entry.ready?.()
      } catch {
        // Unsupported decoding or memory pressure: use the original, don't retry every frame.
      } finally {
        entry.ready = undefined
      }
    }
  } finally {
    decoding = false
  }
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
    typeof createImageBitmap !== 'function'
  )
    return image
  const { a, b, c, d } = ctx.getTransform()
  // Never enlarge a proxy. Keep at least ~1.5 samples per screen pixel.
  if (Math.hypot(a, b) * layer.width > w / 6 || Math.hypot(c, d) * layer.height > h / 6)
    return image
  const entry = entries.get(image)
  if (entry) return entry.bitmap ?? image
  const pending = { ready }
  entries.set(image, pending)
  queue.set(image, pending)
  void pump()
  return image
}

export function releaseProxy(image: HTMLImageElement) {
  const entry = entries.get(image)
  if (!entry) return
  entries.delete(image)
  queue.delete(image)
  entry.ready = undefined
  if (entry.bitmap) {
    pixels -= entry.bitmap.width * entry.bitmap.height
    entry.bitmap.close()
  }
}
