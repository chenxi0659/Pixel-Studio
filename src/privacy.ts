import type { Layer, Redaction } from './model'

// Cache only derived pixels. Key by immutable region list so transforms reuse the raster.
const cache = new Map<Redaction[], { image: HTMLImageElement; canvas: HTMLCanvasElement }>()
let pixels = 0
function drop(key: Redaction[]) {
  const entry = cache.get(key)
  if (entry) {
    pixels -= entry.canvas.width * entry.canvas.height
    entry.canvas.width = entry.canvas.height = 0
    cache.delete(key)
  }
}
export function releaseProtected(image: HTMLImageElement) {
  for (const [key, entry] of cache) if (entry.image === image) drop(key)
}
function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx || ctx.isContextLost()) throw Error('无法创建打码缓冲，请尝试较小的图片')
  return ctx
}
function path(region: Redaction, w: number, h: number) {
  const p = new Path2D()
  if (region.kind === 'rect') {
    const r = region.rect,
      x = Math.floor(r.x * w),
      y = Math.floor(r.y * h)
    p.rect(x, y, Math.ceil((r.x + r.width) * w) - x, Math.ceil((r.y + r.height) * h) - y)
  } else {
    // A union of discs and thick segments also supports one-click dots.
    const r = region.brushSize / 2
    for (const [i, point] of region.points.entries()) {
      const x = point.x * w,
        y = point.y * h
      p.moveTo(x + r, y)
      p.arc(x, y, r, 0, Math.PI * 2)
      p.closePath()
      if (i === 0) continue
      const last = region.points[i - 1],
        u = last.x * w,
        v = last.y * h
      const a = Math.atan2(y - v, x - u),
        dx = Math.sin(a) * r,
        dy = -Math.cos(a) * r
      p.moveTo(u + dx, v + dy)
      p.lineTo(x + dx, y + dy)
      p.lineTo(x - dx, y - dy)
      p.lineTo(u - dx, v - dy)
      p.closePath()
    }
  }
  return p
}
function cover(ctx: CanvasRenderingContext2D, r: Redaction) {
  ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#111111'
  ctx.fill(path(r, ctx.canvas.width, ctx.canvas.height))
}
export function protectedSource(
  layer: Layer,
  image: HTMLImageElement,
): HTMLImageElement | HTMLCanvasElement {
  const list = layer.redactions
  if (!list?.length) return image
  const cached = cache.get(list)
  if (cached?.image === image) {
    cache.delete(list)
    cache.set(list, cached)
    return cached.canvas
  }
  const w = image.naturalWidth,
    h = image.naturalHeight
  while (cache.size && (pixels + w * h > 48e6 || cache.size >= 12)) drop(cache.keys().next().value!)
  const ctx = surface(w, h)
  ctx.drawImage(image, 0, 0)
  const solids = list.filter((r) => r.effect === 'solid')
  // Sanitize first so neighbouring filters cannot sample covered source pixels.
  for (const r of solids) cover(ctx, r)
  for (const r of list) {
    if (r.effect === 'solid') continue
    ctx.save()
    ctx.clip(path(r, w, h))
    if (r.effect === 'pixelate') {
      const small = surface(Math.ceil(w / r.strength), Math.ceil(h / r.strength))
      small.imageSmoothingQuality = 'high'
      small.drawImage(ctx.canvas, 0, 0, small.canvas.width, small.canvas.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small.canvas, 0, 0, w, h)
      small.canvas.width = small.canvas.height = 0
    } else {
      ctx.filter = 'blur(' + r.strength + 'px)'
      ctx.drawImage(ctx.canvas, 0, 0)
    }
    ctx.restore()
  }
  if (list.length > solids.length) for (const r of solids) cover(ctx, r)
  if (ctx.isContextLost()) throw Error('打码渲染失败，已中止输出')
  cache.set(list, { image, canvas: ctx.canvas })
  pixels += w * h
  return ctx.canvas
}
