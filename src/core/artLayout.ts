import { canCollage } from '../collageOptions'
import type { ArtLayoutOptions, Layer, Project } from '../model'
import { rotation, visibleBounds } from './bounds'
import { fullFrame } from './crop'
import { checkSize, MAX_COORDINATE } from './size'

type Board = Pick<Project, 'width' | 'height'>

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
  board: Board,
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
  const layer = { ...source, rotation: degrees }
  function measure(length: number) {
    layer.width = w * length
    layer.height = h * length
    return visibleBounds(layer, angle)
  }
  const fits = (bounds: ReturnType<typeof measure>) =>
    bounds.width <= board.width && bounds.height <= board.height

  // Give narrower photos a little more length so they have comparable visual weight.
  let length = size / Math.sqrt(Math.max(0.5, w * h))
  let bounds = measure(length)
  if (!fits(bounds)) {
    // Rounded corners can change radius as the picture shrinks. The occupied
    // width and height are monotone, even with an asymmetric shadow.
    let low = 0
    for (let i = 0; i < 36; i++) {
      const mid = (length + low) / 2
      if (fits(measure(mid))) low = mid
      else length = mid
    }
    bounds = measure(low)
  }
  if (!fits(bounds) || Math.min(layer.width, layer.height) < 0.001)
    throw Error('画板无法容纳图片及装饰，请扩大画板或减小外边距、阴影和倾角')

  // Clamp the decorated frame, not just the centre of the unrotated photo.
  const left = Math.min(board.width - bounds.width, Math.max(0, cx - bounds.width / 2))
  const top = Math.min(board.height - bounds.height, Math.max(0, cy - bounds.height / 2))
  layer.x = left - bounds.left
  layer.y = top - bounds.top
  if (!validFrame(fullFrame(layer))) throw Error('重排后原图尺寸超限，请先调整图片裁剪')
  return layer
}

/** Return only the selected pictures in their new paint order, bottom first. */
export function artLayout(
  layers: readonly Layer[],
  board: Board,
  { mode, seed, tilt, spread }: ArtLayoutOptions,
): Layer[] {
  checkSize(board.width, board.height)
  if (!canCollage(layers) || new Set(layers.map((layer) => layer.id)).size !== layers.length)
    throw Error('请选择 2–100 张可见、未锁定、未成组的图片')
  if (
    (mode !== 'stack' && mode !== 'focus') ||
    !inRange(seed, 0xffffffff) ||
    !inRange(tilt, 45) ||
    !inRange(spread, 100)
  )
    throw Error('艺术拼贴参数无效，请检查布局、倾角和散落范围')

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
  return photos.map((photo, i) => {
    const lean = (random() * 2 - 1) * tilt
    if (focus && i === 0)
      return place(photo, board, Math.round(lean / 3), short * 0.78, width / 2, height / 2)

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
      board,
      Math.round(lean),
      size * (0.88 + random() * 0.24),
      width * (0.5 + Math.cos(theta) * offset),
      height * (0.5 + Math.sin(theta) * offset),
    )
  })
}
