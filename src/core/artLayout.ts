import { canCollage } from '../collageOptions'
import { normalizeDecoration } from '../decoration'
import type { ArtLayoutOptions, Layer, Project } from '../model'
import { rotation, visibleBounds } from './bounds'
import { fullFrame } from './crop'
import { checkSize, MAX_COORDINATE } from './size'

type Board = Pick<Project, 'width' | 'height'>
type Area = Board & { left: number; top: number }

// The satellites can overlap each other and the main photo, but leave its centre clear.
function around(photo: Layer, { width, height }: Board): Area[] {
  const gap = Math.min(photo.width, photo.height) * 0.08
  // Subtract the gap last on both sides so a centred frame has equal capacity.
  return [
    { left: 0, top: 0, width: photo.x - gap, height },
    { left: photo.x + gap, top: 0, width: width - photo.x - gap, height },
    { left: 0, top: 0, width, height: photo.y - gap },
    { left: 0, top: photo.y + gap, width, height: height - photo.y - gap },
  ]
}

// Mulberry32 keeps layout reproducible without sharing state with other tools.
function generator(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32
  }
}

function inRange(value: number, max: number) {
  return Number.isInteger(value) && value >= 0 && value <= max
}

function validFrame({ x, y, width, height, rotation }: Layer) {
  return (
    width > 0 &&
    height > 0 &&
    [x, y, width, height, rotation].every((n) => Math.abs(n) <= MAX_COORDINATE)
  )
}

/** Fit the rotated frame without scaling fixed-pixel decoration or changing the crop. */
function place(
  source: Layer,
  areas: Area[],
  degrees: number,
  size: number,
  cx: number,
  cy: number,
): Layer {
  if (!validFrame(source)) throw Error('图片位置、尺寸或角度无效')
  const angle = rotation(degrees)
  const longest = Math.max(source.width, source.height)
  const w = source.width / longest
  const h = source.height / longest
  const layer = { ...source, rotation: degrees || 0 }
  function measure(length: number) {
    layer.width = w * length
    layer.height = h * length
    return visibleBounds(layer, angle)
  }
  const fits = (bounds: Board, area: Area, tolerance = 0) =>
    bounds.width <= area.width + tolerance && bounds.height <= area.height + tolerance
  const fitsAny = (bounds: Board) => areas.some((area) => fits(bounds, area))

  // Give narrower photos a little more length so they have comparable visual weight.
  let length = size / Math.sqrt(Math.max(0.5, w * h))
  let bounds = measure(length)
  if (!fitsAny(bounds)) {
    // Rounded corners can change radius as the picture shrinks. The occupied
    // width and height are monotone, even with an asymmetric shadow.
    let low = 0
    for (let i = 0; i < 60; i++) {
      const mid = (length + low) / 2
      if (mid === low || mid === length) break
      if (fitsAny(measure(mid))) low = mid
      else length = mid
    }
    bounds = measure(low)
  }
  // Recomputing the aspect ratio after a resize may lose the last bit. Reuse an
  // already fitting size before picking a side or testing the uncropped extent.
  if (
    Math.abs(layer.width - source.width) < 1e-9 &&
    Math.abs(layer.height - source.height) < 1e-9
  ) {
    const original = visibleBounds(source, angle)
    if (fitsAny(original)) {
      layer.width = source.width
      layer.height = source.height
      bounds = original
    }
  }
  if (!fitsAny(bounds) || Math.min(layer.width, layer.height) < 0.001) {
    if (areas.length > 1) throw Error('主图周围空间不足，请扩大画板或减小装饰和倾角')
    throw Error('画板无法容纳图片及装饰，请扩大画板或减小外边距、阴影和倾角')
  }
  const { borderWidth, padding } = normalizeDecoration(source.decoration ?? {})
  const inset = 2 * (borderWidth - padding)
  if (inset > 0 && Math.min(layer.width, layer.height) < inset + 1)
    throw Error('缩小后描边会遮住图片，请减小描边宽度或扩大画板')

  // Fit strictly above. Only when comparing sides, allow for rounding of equal
  // extents (e.g. sin and cos at 45°) so a tiny difference can't discard a side.
  const tolerance = 8 * Number.EPSILON * Math.max(bounds.width, bounds.height)
  const left = cx - bounds.width / 2
  const top = cy - bounds.height / 2
  let best = Infinity
  for (const area of areas) {
    if (!fits(bounds, area, tolerance)) continue
    const x = Math.min(area.left + area.width - bounds.width, Math.max(area.left, left))
    const y = Math.min(area.top + area.height - bounds.height, Math.max(area.top, top))
    const distance = Math.hypot(x - left, y - top)
    if (distance >= best) continue
    best = distance
    layer.x = x - bounds.left
    layer.y = y - bounds.top
  }
  if (!validFrame(fullFrame(layer))) throw Error('重排后原图尺寸超限，请先调整图片裁剪')
  return layer
}

/** Return only the selected pictures in their new paint order, bottom first. */
export function artLayout(
  layers: readonly Layer[],
  board: Board,
  { mode, seed, tilt, spread, overlap = 50, variation = 30 }: ArtLayoutOptions,
): Layer[] {
  checkSize(board.width, board.height)
  if (!canCollage(layers) || new Set(layers.map((layer) => layer.id)).size !== layers.length)
    throw Error('请选择 2–100 张可见、未锁定、未成组的图片')
  if (
    (mode !== 'stack' && mode !== 'focus') ||
    !inRange(seed, 0xffffffff) ||
    !inRange(tilt, 45) ||
    !inRange(spread, 100) ||
    !inRange(overlap, 100) ||
    !inRange(variation, 100)
  )
    throw Error('艺术拼贴参数无效，请检查布局、倾角、散落范围、重叠程度和大小差异')

  // Canonicalise before shuffling so replaying a seed cannot shuffle its own result.
  const photos = [...layers].sort((a, b) => (a.id < b.id ? -1 : 1))
  const random = generator(seed)
  for (let i = photos.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[photos[i], photos[j]] = [photos[j], photos[i]]
  }

  const { width, height } = board
  const short = Math.min(width, height)
  const cell = Math.sqrt((width * height) / photos.length)
  const turn = 2 * Math.PI
  const start = random() * turn
  const focus = mode === 'focus'
  const distance = spread / 100
  // Spread sets the centre positions; overlap controls the area occupied at those positions.
  // Keep the focal photo at its established size, varying the surrounding prints instead.
  const scale = 1 + (overlap - 50) * (focus ? 0.004 : 0.007)
  const jitter = variation * 0.004
  let areas = [{ width, height, left: 0, top: 0 }]
  return photos.map((photo, i) => {
    const lean = (random() * 2 - 1) * tilt
    if (focus && i === 0) {
      const main = place(photo, areas, Math.round(lean / 3), short * 0.78, width / 2, height / 2)
      areas = around(main, board)
      return main
    }

    // Distribute a few satellites evenly. For larger sets use a golden-angle
    // spiral, painting from the outside in so the top photos stay near the centre.
    const ring = focus && photos.length <= 9
    const phase = ring ? (i - 1) / (photos.length - 1) : i * ((3 - Math.sqrt(5)) / 2)
    const theta = start + turn * phase + (random() - 0.5) * 0.24
    const radius = ring ? 1 : Math.sqrt((photos.length - i - 0.5) / photos.length)
    const offset = focus ? 0.24 + distance * 0.18 * radius : distance * 0.39 * radius
    const size = focus ? Math.min(short * 0.34, cell * 0.82) : Math.min(short * 0.59, cell * 1.34)
    return place(
      photo,
      areas,
      Math.round(lean),
      size * scale * (1 - jitter + random() * (2 * jitter)),
      width * (0.5 + Math.cos(theta) * offset),
      height * (0.5 + Math.sin(theta) * offset),
    )
  })
}
