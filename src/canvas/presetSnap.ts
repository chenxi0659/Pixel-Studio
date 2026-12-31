import { rotatedHalfExtents, rotation } from '../core/bounds'
import type { PresetWindow, UV } from '../model'

export type Guides = { x?: number; y?: number }
const threshold = 5

// Match corresponding edges only. Snapping an opposite edge can push the
// entire picture out of its opening. Prefer the centre in an exact tie.
function axis(
  position: number,
  half: number,
  start: number,
  end: number,
  delta: number,
  scale: number,
) {
  let offset = delta,
    guide: number | undefined
  let distance = threshold
  for (const [target, center] of [
    [(start + end) / 2, (start + end) / 2],
    [start, start + half],
    [end, end - half],
  ]) {
    const correction = center - position
    const gap = Math.abs(correction * scale - delta * scale)
    if (gap < distance - 1e-9 && (delta !== 0 || correction === 0)) {
      offset = correction
      guide = target
      distance = gap
    }
  }
  return { offset, guide }
}

export function snapPicture({ image, frame }: PresetWindow, delta: UV, scale: number) {
  const half = rotatedHalfExtents(image.width, image.height, 0, rotation(image.rotation))
  const x = axis(image.x, half.x, frame.left, frame.right, delta.x, scale)
  const y = axis(image.y, half.y, frame.top, frame.bottom, delta.y, scale)
  return { delta: { x: x.offset, y: y.offset }, guides: { x: x.guide, y: y.guide } }
}

// Scale about the current cursor, never translate the photo to manufacture
// an alignment. Compare the *raw* accumulated zoom so small wheel ticks escape.
export function snapZoom(
  { image, frame }: PresetWindow,
  anchor: UV,
  factor: number,
  delta: UV,
  scale: number,
  pivot = anchor,
) {
  const half = rotatedHalfExtents(image.width, image.height, 0, rotation(image.rotation))
  const x = image.x + (image.x - anchor.x) * (factor - 1) + delta.x
  const y = image.y + (image.y - anchor.y) * (factor - 1) + delta.y
  let ratio = 1,
    distance = threshold
  const guides: Guides = {}
  for (const [axis, edge, target] of [
    ['x', x - half.x * factor, frame.left],
    ['x', x + half.x * factor, frame.right],
    ['y', y - half.y * factor, frame.top],
    ['y', y + half.y * factor, frame.bottom],
  ] as const) {
    const radius = edge - pivot[axis]
    const candidate = (target - pivot[axis]) / radius
    const gap = Math.abs(candidate - 1) * factor * Math.max(half.x, half.y) * scale
    if (
      candidate > 0 &&
      gap < distance &&
      Math.abs(target - edge) * scale < threshold &&
      Math.abs(candidate - 1) < 0.08
    ) {
      ratio = candidate
      distance = gap
    }
  }
  const zoom = factor * ratio
  // An already aligned picture must not trap a succession of tiny scrolls.
  if (Math.abs(zoom - 1) < 1e-10 && !delta.x && !delta.y) return { factor, delta, guides }
  const shift = {
    x: delta.x * ratio + (anchor.x - pivot.x) * (ratio - 1),
    y: delta.y * ratio + (anchor.y - pivot.y) * (ratio - 1),
  }
  for (const [key, center, radius, lo, hi] of [
    ['x', image.x, half.x, frame.left, frame.right],
    ['y', image.y, half.y, frame.top, frame.bottom],
  ] as const) {
    const pos = center + (center - anchor[key]) * (zoom - 1) + shift[key]
    if (Math.abs(pos - radius * zoom - lo) < 1e-7) guides[key] = lo
    else if (Math.abs(pos + radius * zoom - hi) < 1e-7) guides[key] = hi
  }
  return { factor: zoom, delta: shift, guides }
}
