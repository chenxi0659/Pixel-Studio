import { normalizeAnnotation } from './annotation'
import type { Annotation, Layer, UV } from './model'

export function isInk(kind: Annotation['kind']) {
  return kind === 'pen' || kind === 'highlighter'
}

export function inkOpacity(kind: Annotation['kind']) {
  return kind === 'highlighter' ? 0.4 : 1
}

export function makeInk(style: Annotation, points: readonly UV[]): Layer | null {
  if (!isInk(style.kind) || !points.length) return null
  const annotation = normalizeAnnotation({ ...style, fill: null })
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const { x, y } of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  const w = right - left,
    h = bottom - top
  // A zero-span axis always runs down the centre, including single clicks.
  const ink =
    w || h
      ? points.map(({ x, y }) => ({
          x: w ? (x - left) / w : 0.5,
          y: h ? (y - top) / h : 0.5,
        }))
      : [{ x: 0.5, y: 0.5 }]
  return {
    id: crypto.randomUUID(),
    name: style.kind === 'pen' ? '自由画笔' : '荧光笔',
    annotation,
    ink,
    x: left + w / 2,
    y: top + h / 2,
    width: w + annotation.strokeWidth,
    height: h + annotation.strokeWidth,
    rotation: 0,
    visible: true,
    opacity: inkOpacity(style.kind),
  }
}

// Use a single stroke operation. Overlapping segments within a highlighter
// gesture share one alpha application, while separate layers composite normally.
function trace(points: readonly UV[], w?: number, h?: number) {
  const path = new Path2D()
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const x = w === undefined ? p.x : (p.x - 0.5) * w
    const y = h === undefined ? p.y : (p.y - 0.5) * h
    if (!i) path.moveTo(x, y)
    else path.lineTo(x, y)
  }
  return path
}

function paint(ctx: CanvasRenderingContext2D, style: Annotation, path: Path2D) {
  ctx.strokeStyle = style.color
  ctx.lineWidth = style.strokeWidth
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.stroke(path)
}

function dot(ctx: CanvasRenderingContext2D, style: Annotation, x: number, y: number) {
  const path = new Path2D()
  path.arc(x, y, style.strokeWidth / 2, 0, Math.PI * 2)
  ctx.fillStyle = style.color
  ctx.fill(path)
}

export function drawInk(ctx: CanvasRenderingContext2D, points: readonly UV[], style: Annotation) {
  if (!points.length) return
  if (points.length === 1) dot(ctx, style, points[0].x, points[0].y)
  else paint(ctx, style, trace(points))
}

// Path2D is derived data only. The weak key lets history/asset cleanup release paths.
const paths = new WeakMap<readonly UV[], { w: number; h: number; path: Path2D }>()
export function drawInkLayer(
  ctx: CanvasRenderingContext2D,
  points: readonly UV[],
  style: Annotation,
  width: number,
  height: number,
) {
  if (points.length === 1) return dot(ctx, style, 0, 0)
  const w = Math.max(0, width - style.strokeWidth),
    h = Math.max(0, height - style.strokeWidth)
  let cached = paths.get(points)
  if (!cached || cached.w !== w || cached.h !== h) {
    cached = { w, h, path: trace(points, w, h) }
    paths.set(points, cached)
  }
  paint(ctx, style, cached.path)
}
