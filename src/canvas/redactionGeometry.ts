import type { Crop, Redaction, RedactionLayer, Region, UV } from '../model'
import { redactionPixelRect, redactionRadius } from '../redactionShape'

type Size = Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>
export type Corner = { x: 0 | 1; y: 0 | 1 }
export type GeometryEdit = { region: Region; brushSize?: number }
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

// Bounds are in unflipped source UV. Round nibs stay circular in original pixels,
// even when the picture is stretched. Only their centres have to stay on the image.
function centres(r: Redaction): Crop {
  if (r.kind === 'rect') return r.rect
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const p of r.points) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function redactionBounds(r: Redaction, { naturalWidth: w, naturalHeight: h }: Size): Crop {
  if (r.kind === 'rect') {
    const b = redactionPixelRect(r.rect, w, h)
    return { x: b.x / w, y: b.y / h, width: b.width / w, height: b.height / h }
  }
  const b = centres(r)
  const radius = redactionRadius(r)
  const dx = radius / w,
    dy = radius / h
  return { x: b.x - dx, y: b.y - dy, width: b.width + 2 * dx, height: b.height + 2 * dy }
}

function contains(r: Redaction, p: UV, { naturalWidth: w, naturalHeight: h }: Size) {
  const px = p.x * w,
    py = p.y * h
  if (r.kind === 'rect') {
    const b = redactionPixelRect(r.rect, w, h)
    return px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height
  }
  const radius = redactionRadius(r)
  let a = r.points[0]
  for (const b of r.points) {
    const dx = b.x * w - a.x * w,
      dy = b.y * h - a.y * h
    const x = px - a.x * w,
      y = py - a.y * h
    const length2 = dx * dx + dy * dy
    const t = length2 ? clamp((x * dx + y * dy) / length2, 0, 1) : 0
    if ((x - t * dx) ** 2 + (y - t * dy) ** 2 <= radius ** 2) return true
    a = b
  }
  return false
}

export function hitRedaction(
  children: readonly RedactionLayer[],
  p: UV,
  size: Size,
  mode: 'edit' | 'context' = 'edit',
) {
  // protectedSource reapplies all solid covers above the local filters.
  for (const solid of [true, false]) {
    for (let i = children.length - 1; i >= 0; --i) {
      const child = children[i]
      if (!child.visible || (child.value.effect === 'solid') !== solid) continue
      if (contains(child.value, p, size)) return child.locked && mode === 'edit' ? undefined : child
    }
  }
}

/** Recompute from the press snapshot each time. Corner flags refer to source axes. */
export function editRedaction(
  r: Redaction,
  size: Size,
  delta: UV,
  corner?: Corner,
): GeometryEdit | undefined {
  if (![delta.x, delta.y].every(Number.isFinite) || (!delta.x && !delta.y)) return
  const b = centres(r)
  if (!corner) {
    const x = clamp(delta.x, -b.x, 1 - b.x - b.width)
    const y = clamp(delta.y, -b.y, 1 - b.y - b.height)
    if (!x && !y) return
    if (r.kind === 'rect') {
      return { region: { kind: 'rect', rect: { ...b, x: b.x + x, y: b.y + y } } }
    }
    const points = r.points.map((p) => ({ x: clamp(p.x + x, 0, 1), y: clamp(p.y + y, 0, 1) }))
    return { region: { kind: 'brush', points } }
  }
  const dx = corner.x ? delta.x : -delta.x,
    dy = corner.y ? delta.y : -delta.y
  const { naturalWidth: w, naturalHeight: h } = size
  if (r.kind === 'rect') {
    const width = clamp(b.width + dx, Math.min(b.width, 1 / w), corner.x ? 1 - b.x : b.x + b.width)
    const height = clamp(
      b.height + dy,
      Math.min(b.height, 1 / h),
      corner.y ? 1 - b.y : b.y + b.height,
    )
    if (width === b.width && height === b.height) return
    const x = corner.x ? b.x : b.x + b.width - width
    const y = corner.y ? b.y : b.y + b.height - height
    return { region: { kind: 'rect', rect: { x, y, width, height } } }
  }
  // Project onto the stroke diagonal, excluding the constant solid-cover outset.
  const d = r.brushSize
  const spanX = b.width * w,
    spanY = b.height * h
  const width = spanX + d,
    height = spanY + d
  const factor = 1 + (dx * w * width + dy * h * height) / (width ** 2 + height ** 2)
  const roomX = (corner.x ? 1 - b.x : b.x + b.width) * w
  const roomY = (corner.y ? 1 - b.y : b.y + b.height) * h
  const max = Math.min(
    300,
    (d * (roomX + d / 2)) / (spanX + d / 2),
    (d * (roomY + d / 2)) / (spanY + d / 2),
  )
  // Shrinking moves the fixed end's centre toward the source edge. Stop the
  // diameter there, but let the centreline continue shrinking independently.
  const clearance = Math.max(0, Math.min(w - roomX, h - roomY))
  const min = Math.min(d, Math.max(2, Math.ceil(d - 2 * clearance - 1e-9)))
  const brushSize = clamp(Math.round(d * factor), min, Math.max(d, Math.floor(max + 1e-9)))
  // Rounding or clamping the nib must never quantize the centreline. Its fixed
  // end moves only by the actual radius change to hold the opposite corner.
  const shift = (brushSize - d) / 2
  const maxScale = Math.min(
    spanX ? (roomX - shift) / spanX : Infinity,
    spanY ? (roomY - shift) / spanY : Infinity,
  )
  const k = clamp(factor, 1 / Math.max(1, spanX, spanY), Math.max(1, maxScale))
  if (brushSize === d && (k === 1 || (!spanX && !spanY))) return
  // Bound floating-point drift on both axes before transforming the samples.
  const x = clamp(b.x + (corner.x ? shift / w : b.width * (1 - k) - shift / w), 0, 1 - b.width * k)
  const y = clamp(
    b.y + (corner.y ? shift / h : b.height * (1 - k) - shift / h),
    0,
    1 - b.height * k,
  )
  const points = r.points.map((p) => ({
    x: clamp(x + (p.x - b.x) * k, 0, 1),
    y: clamp(y + (p.y - b.y) * k, 0, 1),
  }))
  return { region: { kind: 'brush', points }, brushSize }
}
