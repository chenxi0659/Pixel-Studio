import type { Bounds } from './core/bounds'

/** Composite in device pixels, then apply the target's clip and opacity exactly once. */
export function compositeSurface(
  target: CanvasRenderingContext2D,
  bounds: Bounds,
  name: string,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  if (bounds.width <= 0 || bounds.height <= 0) return
  const canvas = document.createElement('canvas')
  canvas.width = bounds.width
  canvas.height = bounds.height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx || ctx.isContextLost()) throw Error(`无法创建${name}缓冲，请减小画布尺寸`)
    const { a, b, c, d, e, f } = target.getTransform()
    ctx.setTransform(a, b, c, d, e - bounds.left, f - bounds.top)
    ctx.imageSmoothingEnabled = target.imageSmoothingEnabled
    ctx.imageSmoothingQuality = target.imageSmoothingQuality
    paint(ctx)
    if (ctx.isContextLost()) throw Error(`${name}缓冲已丢失，请重试`)
    target.save()
    try {
      target.resetTransform()
      target.drawImage(canvas, bounds.left, bounds.top)
    } finally {
      target.restore()
    }
  } finally {
    canvas.width = canvas.height = 0
  }
}
