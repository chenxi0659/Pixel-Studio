import { protectedSource } from './privacy'
import { getAsset } from './assets'
import { previewSource } from './assets/proxy'
import { layerContent } from './core/references'
import type { Layer, Mask } from './model'
import { whole } from './core/crop'
import { drawTextBody } from './text'
import { drawAnnotation } from './annotation'
import { drawInkLayer } from './ink'
import { drawMarker } from './marker'
import { normalizeDecoration } from './decoration'
import { drawDecoratedImage } from './decorationRender'
import { boardFromCentre, drawPreset, type BoardTransform } from './presetRender'

export function shape(ctx: CanvasRenderingContext2D, mask: Mask, w: number, h: number) {
  const a = w / 2,
    b = h / 2
  ctx.beginPath()
  switch (mask) {
    case 'rect':
      ctx.rect(-a, -b, w, h)
      break
    case 'rounded':
      ctx.roundRect(-a, -b, w, h, Math.min(w, h) * 0.16)
      break
    case 'circle':
      ctx.arc(0, 0, Math.min(a, b), 0, Math.PI * 2)
      break
    case 'ellipse':
      ctx.ellipse(0, 0, a, b, 0, 0, Math.PI * 2)
      break
    case 'heart':
      ctx.moveTo(0, b)
      ctx.bezierCurveTo(-0.22 * a, 0.7 * b, -a, 0.1 * b, -a, -0.42 * b)
      ctx.bezierCurveTo(-a, -1.1 * b, -0.32 * a, -1.21 * b, 0, -0.62 * b)
      ctx.bezierCurveTo(0.32 * a, -1.21 * b, a, -1.1 * b, a, -0.42 * b)
      ctx.bezierCurveTo(a, 0.1 * b, 0.22 * a, 0.7 * b, 0, b)
      break
    default: {
      const n = { triangle: 3, pentagon: 5, hexagon: 6, diamond: 4, star: 10 }[mask]
      const points = Array.from({ length: n }, (_, i) => {
        const angle = (2 * Math.PI * i) / n - Math.PI / 2,
          r = mask === 'star' && i % 2 ? 0.45 : 1
        return [Math.cos(angle) * r, Math.sin(angle) * r]
      })
      const xs = points.map((p) => p[0]),
        ys = points.map((p) => p[1])
      const minX = Math.min(...xs),
        minY = Math.min(...ys)
      for (const [x, y] of points)
        ctx.lineTo(
          ((x - minX) / (Math.max(...xs) - minX)) * w - a,
          ((y - minY) / (Math.max(...ys) - minY)) * h - b,
        )
    }
  }
  ctx.closePath()
}
// Both export and Fabric apply position, rotation and opacity outside this routine.
export function drawLayer(
  ctx: CanvasRenderingContext2D,
  l: Layer,
  board?: BoardTransform,
  onProxyReady?: () => void,
) {
  const content = layerContent(l)
  if (content.kind === 'preset')
    return drawPreset(ctx, board ?? boardFromCentre(ctx, l), content.value, (surface, image) =>
      drawPicture(surface, image, image.assetId),
    )
  if (content.kind === 'marker') return drawMarker(ctx, content.value, l.width)
  if (content.kind === 'annotation') {
    ctx.save()
    if (l.ink) drawInkLayer(ctx, l.ink, content.value, l.width, l.height)
    else drawAnnotation(ctx, content.value, l.width, l.height)
    ctx.restore()
    return
  }
  if (content.kind === 'text') {
    ctx.save()
    drawTextBody(ctx, content.value, l.width, l.height)
    ctx.restore()
    return
  }
  drawPicture(ctx, l, content.value, onProxyReady)
}

function drawPicture(
  ctx: CanvasRenderingContext2D,
  l: Layer,
  assetId: string,
  onProxyReady?: () => void,
) {
  const image = getAsset(assetId).image
  if (l.decoration) {
    const decoration = normalizeDecoration(l.decoration)
    if (
      decoration.borderWidth ||
      decoration.background !== 'none' ||
      (decoration.tape && decoration.padding) ||
      (decoration.shadow && decoration.shadowOpacity)
    ) {
      return drawDecoratedImage(ctx, l, decoration, (surface) =>
        drawImageLayer(surface, l, image, decoration.radius),
      )
    }
    return drawImageLayer(ctx, l, image, decoration.radius)
  }
  drawImageLayer(ctx, l, image, 0, onProxyReady)
}

// Apply the mask zoom before expanding a crop that could overflow a Canvas float.
// If both factors are tiny, divide the smaller one first to avoid underflow.
function sourceSpan(size: number, zoom: number, crop: number) {
  if (size < 1 && zoom < 1) return (Math.min(size, zoom) / crop) * Math.max(size, zoom)
  return (size * zoom) / crop
}

function drawImageLayer(
  ctx: CanvasRenderingContext2D,
  l: Layer,
  image: HTMLImageElement,
  radius = 0,
  onProxyReady?: () => void,
) {
  const { width: w, height: h } = l,
    c = l.crop ?? whole
  const original = protectedSource(l, image)
  const source =
    onProxyReady && original === image ? previewSource(image, l, ctx, onProxyReady) : original
  ctx.save()
  try {
    if (radius) {
      ctx.beginPath()
      ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(radius, w / 2, h / 2))
      ctx.clip()
    }
    const angle = l.mask ? ((l.maskAngle ?? 0) * Math.PI) / 180 : 0
    if (angle) {
      // The rotated local path must not reveal pixels outside the transform handles.
      ctx.beginPath()
      ctx.rect(-w / 2, -h / 2, w, h)
      ctx.clip()
    }
    ctx.rotate(angle)
    shape(ctx, l.mask ?? 'rect', w, h)
    ctx.clip()
    ctx.rotate(-angle)
    if (l.mask) ctx.translate((l.innerX ?? 0) * w, (l.innerY ?? 0) * h)
    const zoom = l.mask ? (l.innerZoom ?? 1) : 1
    // Keep magnification in the matrix for the editor's original resampling.
    // Apply reductions to the spans first: a tiny crop alone may overflow Canvas.
    const magnify = Math.max(1, zoom)
    const reduce = Math.min(1, zoom)
    ctx.scale(l.flipX ? -magnify : magnify, l.flipY ? -magnify : magnify)
    // Panning can reveal pixels outside the crop, so always draw the full source.
    const width = sourceSpan(w, reduce, c.width)
    const height = sourceSpan(h, reduce, c.height)
    const x = -width * (c.x + c.width / 2)
    const y = -height * (c.y + c.height / 2)
    ctx.drawImage(source, x, y, width, height)
  } finally {
    ctx.restore()
  }
}
