import { previewPixelBudget } from './memory'
import { normalizeAdjustments } from './adjustments'
import { colorTemperatureFilter } from './colorTemperature'
import { sharpenFilter } from './detailFilter'
import type { Adjustments, Layer, Redaction } from './model'
import { redactionPixelRect, redactionRadius } from './redactionShape'

// One reusable full-resolution surface per layer. Repaint only when its source,
// filter values or immutable regions change, never on viewport or crop changes.
interface Entry {
  image: HTMLImageElement
  regions: Layer['redactions']
  key: string
  ctx: CanvasRenderingContext2D
}
const cache = new Map<string, Entry>()
let pixels = 0
function drop(key: string) {
  const entry = cache.get(key)
  if (entry) {
    const { canvas } = entry.ctx
    pixels -= canvas.width * canvas.height
    canvas.width = canvas.height = 0
    cache.delete(key)
  }
}

function adjustmentFilter({
  brightness,
  contrast,
  saturation,
  exposure,
  temperature,
  monochrome,
}: Adjustments) {
  const filters: string[] = []
  if (exposure) filters.push(`brightness(${2 ** (exposure / 100)})`)
  if (brightness || contrast || saturation)
    filters.push(
      `brightness(${100 + brightness}%) contrast(${100 + contrast}%) saturate(${100 + saturation}%)`,
    )
  if (temperature) filters.push(colorTemperatureFilter(temperature))
  if (monochrome) filters.push('grayscale(1)')
  return filters.join(' ') || 'none'
}
export function releaseProtected(image: HTMLImageElement) {
  for (const [key, entry] of cache) if (entry.image === image) drop(key)
}
function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx || ctx.isContextLost()) throw Error('无法创建图片处理缓冲，请尝试较小的图片')
  return ctx
}
function path(region: Redaction, w: number, h: number) {
  const p = new Path2D()
  if (region.kind === 'rect') {
    const { x, y, width, height } = redactionPixelRect(region.rect, w, h)
    p.rect(x, y, width, height)
  } else {
    // A union of discs and thick segments also supports one-click dots.
    const r = redactionRadius(region)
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
// Extend edge pixels so the blur kernel never samples transparent black outside the image.
function blur(ctx: CanvasRenderingContext2D, radius: number) {
  const { width: w, height: h } = ctx.canvas
  const pad = Math.ceil(3 * radius)
  const padded = surface(w + 2 * pad, h + 2 * pad)
  function spans(size: number) {
    return [
      [0, 1, 0, pad],
      [0, size, pad, size],
      [size - 1, 1, pad + size, pad],
    ]
  }
  padded.imageSmoothingEnabled = false
  for (const [x, sw, dx, dw] of spans(w)) {
    for (const [y, sh, dy, dh] of spans(h)) {
      padded.drawImage(ctx.canvas, x, y, sw, sh, dx, dy, dw, dh)
    }
  }
  ctx.filter = 'blur(' + radius + 'px)'
  ctx.drawImage(padded.canvas, -pad, -pad)
  padded.canvas.width = padded.canvas.height = 0
}

function applyDetailAdjustments(ctx: CanvasRenderingContext2D, sharpness: number, radius: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'copy'
  if (sharpness) {
    ctx.filter = sharpenFilter(sharpness)
    ctx.drawImage(ctx.canvas, 0, 0)
  }
  if (radius) {
    ctx.filter = 'none'
    blur(ctx, radius)
  }
  ctx.restore()
}

export function protectedSource(
  layer: Layer,
  image: HTMLImageElement,
): HTMLImageElement | HTMLCanvasElement {
  const adjustments = normalizeAdjustments(layer.adjustments ?? {})
  const filter = adjustmentFilter(adjustments)
  const { sharpness, blur: radius } = adjustments
  const key = `${filter}|${sharpness}|${radius}`
  const { id, redactions } = layer
  if (!redactions?.length && filter === 'none' && !sharpness && !radius) {
    drop(id)
    return image
  }
  const cached = cache.get(id)
  const w = image.naturalWidth,
    h = image.naturalHeight
  let ctx: CanvasRenderingContext2D
  if (cached?.image === image && !cached.ctx.isContextLost()) {
    cache.delete(id)
    if (cached.regions === redactions && cached.key === key) {
      cache.set(id, cached)
      return cached.ctx.canvas
    }
    // Detach before drawing so an exception cannot serve partially updated pixels.
    pixels -= w * h
    ctx = cached.ctx
    ctx.clearRect(0, 0, w, h)
  } else {
    drop(id)
    while (cache.size && (pixels + w * h > previewPixelBudget() * 2 || cache.size >= 12))
      drop(cache.keys().next().value!)
    ctx = surface(w, h)
  }
  ctx.filter = filter
  ctx.drawImage(image, 0, 0)
  ctx.filter = 'none'
  // Cache by the immutable child list, including visibility. Filter only on a miss.
  const visible = redactions?.filter((r) => !r.layerState?.hidden)
  if (sharpness || radius) {
    // A spatial filter must not spread pixels from beneath a solid cover.
    for (const r of visible ?? []) if (r.effect === 'solid') cover(ctx, r)
    applyDetailAdjustments(ctx, sharpness, radius)
  }
  if (visible?.length) applyRedactions(ctx, visible)
  if (ctx.isContextLost()) throw Error('图片处理失败，已中止输出')
  cache.set(id, { image, regions: redactions, key, ctx })
  pixels += w * h
  return ctx.canvas
}

function applyRedactions(ctx: CanvasRenderingContext2D, list: Redaction[]) {
  const { width: w, height: h } = ctx.canvas
  const solids = list.filter((r) => r.effect === 'solid')
  // Sanitize first so neighbouring filters cannot sample covered source pixels.
  for (const r of solids) cover(ctx, r)
  for (const r of list) {
    if (r.effect === 'solid') continue
    ctx.save()
    ctx.clip(path(r, w, h))
    // Replace the selected pixels, including their alpha, to remove sharp silhouettes.
    ctx.globalCompositeOperation = 'copy'
    if (r.effect === 'pixelate') {
      const small = surface(Math.ceil(w / r.strength), Math.ceil(h / r.strength))
      small.imageSmoothingQuality = 'high'
      small.drawImage(ctx.canvas, 0, 0, small.canvas.width, small.canvas.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small.canvas, 0, 0, w, h)
      small.canvas.width = small.canvas.height = 0
    } else {
      blur(ctx, r.strength)
    }
    ctx.restore()
  }
  if (list.length > solids.length) for (const r of solids) cover(ctx, r)
}
