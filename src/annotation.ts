import type { Annotation, Layer, UV } from './model'

export const defaultAnnotation: Annotation = {
  kind: 'arrow',
  color: '#ff453a',
  strokeWidth: 6,
  fill: null,
}
const names = { arrow: '箭头', line: '直线', rect: '矩形', ellipse: '椭圆' }

export function normalizeAnnotation(style: Annotation): Annotation {
  const valid = (color: string | null) => color && /^#[0-9a-f]{6}$/i.test(color)
  return {
    kind: style.kind,
    color: valid(style.color) ? style.color : defaultAnnotation.color,
    fill: valid(style.fill) ? style.fill : null,
    strokeWidth: Number.isFinite(style.strokeWidth)
      ? Math.min(64, Math.max(1, style.strokeWidth))
      : 6,
  }
}

// The line's axis follows its start and end points. Its hit box stays usable at thin widths.
function headLength(length: number, stroke: number) {
  return Math.min(length * 0.6, Math.max(10, stroke * 4))
}
export function lineHeight(style: Annotation, length: number) {
  const head = style.kind === 'arrow' ? headLength(length, style.strokeWidth) : 0
  return Math.max(12, style.strokeWidth, head)
}

/** The same local outline defines both the painted arrow and its export bounds. */
export function arrowOutline(width: number, stroke: number) {
  const x = width / 2
  const head = headLength(width, stroke)
  const shaft = Math.min(stroke / 2, head / 4)
  return [
    [-x, -shaft],
    [x - head, -shaft],
    [x - head, -head / 2],
    [x, 0],
    [x - head, head / 2],
    [x - head, shaft],
    [-x, shaft],
  ] as const
}

export function makeAnnotation(
  style: Annotation,
  start: UV,
  end: UV,
  shift: boolean,
): Layer | null {
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return null
  const annotation = normalizeAnnotation(style)
  const { kind } = annotation
  if (kind === 'pen' || kind === 'highlighter') return null
  let dx = end.x - start.x,
    dy = end.y - start.y
  let width: number,
    height: number,
    rotation = 0
  if (kind === 'line' || kind === 'arrow') {
    width = Math.hypot(dx, dy)
    height = lineHeight(annotation, width)
    let angle = Math.atan2(dy, dx)
    if (shift) {
      angle = (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4
      dx = width * Math.cos(angle)
      dy = width * Math.sin(angle)
    }
    rotation = (angle * 180) / Math.PI
  } else {
    if (shift) {
      const side = Math.max(Math.abs(dx), Math.abs(dy))
      dx = dx < 0 ? -side : side
      dy = dy < 0 ? -side : side
    }
    width = Math.abs(dx)
    height = Math.abs(dy)
  }
  if (width < 2 || height < 2) return null
  return {
    id: crypto.randomUUID(),
    name: names[kind],
    annotation,
    x: start.x + dx / 2,
    y: start.y + dy / 2,
    width,
    height,
    rotation,
    visible: true,
    opacity: 1,
  }
}

export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  style: Annotation,
  w: number,
  h: number,
) {
  const { kind, color, strokeWidth, fill } = style
  const path = new Path2D()
  const x = w / 2,
    y = h / 2
  ctx.fillStyle = color
  if (kind === 'line') {
    ctx.fillRect(-x, -strokeWidth / 2, w, strokeWidth)
    return
  }
  if (kind === 'arrow') {
    // One silhouette avoids a darker join at partial opacity.
    for (const [px, py] of arrowOutline(w, strokeWidth)) path.lineTo(px, py)
    path.closePath()
    ctx.fill(path)
    return
  }
  function outline(rx: number, ry: number) {
    const p = new Path2D()
    if (kind === 'rect') p.rect(-rx, -ry, 2 * rx, 2 * ry)
    else p.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    return p
  }
  path.addPath(outline(x, y))
  if (x > strokeWidth && y > strokeWidth) {
    const inside = outline(x - strokeWidth, y - strokeWidth)
    path.addPath(inside)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(inside)
      ctx.fillStyle = color
    }
  }
  ctx.fill(path, 'evenodd')
}
