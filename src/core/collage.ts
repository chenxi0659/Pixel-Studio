import { canCollage } from '../collageOptions'
import { normalizeDecoration, sameDecoration } from '../decoration'
import type { CollageOptions, ImageDecoration, Layer } from '../model'

type Bounds = { left: number; top: number; width: number; height: number }
type Tile = { layer: Layer; bounds: Bounds }
type Rotation = { cos: number; sin: number }

function rotation(angle: number): Rotation {
  const normalized = angle % 360
  // Exact quarter turns keep integer frame extents from rounding up by one.
  switch (normalized) {
    case 0:
      return { cos: 1, sin: 0 }
    case 90:
    case -270:
      return { cos: 0, sin: 1 }
    case 180:
    case -180:
      return { cos: -1, sin: 0 }
    case 270:
    case -90:
      return { cos: 0, sin: -1 }
  }
  const radians = (normalized * Math.PI) / 180
  return { cos: Math.cos(radians), sin: Math.sin(radians) }
}

function rotatedHalfExtents(width: number, height: number, radius: number, { cos, sin }: Rotation) {
  // A rounded rectangle is an inset rectangle expanded by a disk of the same radius.
  const ax = Math.abs(cos)
  const ay = Math.abs(sin)
  const halfWidth = width / 2 - radius
  const halfHeight = height / 2 - radius
  return {
    x: ax * halfWidth + ay * halfHeight + radius,
    y: ay * halfWidth + ax * halfHeight + radius,
  }
}

function visibleBounds(layer: Layer, angle: Rotation): Bounds {
  const d = normalizeDecoration(layer.decoration ?? {})
  const shadow = d.shadow && d.shadowOpacity > 0
  const padding = d.background !== 'none' || d.borderWidth || shadow ? d.padding : 0
  const innerRadius = Math.min(d.radius, layer.width / 2, layer.height / 2)
  const radius = innerRadius ? innerRadius + padding : 0
  const half = rotatedHalfExtents(
    layer.width + 2 * padding,
    layer.height + 2 * padding,
    radius,
    angle,
  )
  const x = shadow ? d.shadowX * angle.cos - d.shadowY * angle.sin : 0
  const y = shadow ? d.shadowX * angle.sin + d.shadowY * angle.cos : 0
  const blur = shadow ? 3 * d.shadowBlur : 0
  const left = -half.x + Math.min(0, x - blur)
  const top = -half.y + Math.min(0, y - blur)
  return {
    left,
    top,
    width: half.x + Math.max(0, x + blur) - left,
    height: half.y + Math.max(0, y + blur) - top,
  }
}

function sharedDecoration(source: Layer): Partial<ImageDecoration> {
  const {
    radius,
    borderWidth,
    borderColor,
    shadow,
    shadowColor,
    shadowOpacity,
    shadowX,
    shadowY,
    shadowBlur,
  } = normalizeDecoration(source.decoration ?? {})
  return {
    radius,
    borderWidth,
    borderColor,
    shadow,
    shadowColor,
    shadowOpacity,
    shadowX,
    shadowY,
    shadowBlur,
  }
}

function scaleTile(
  layer: Layer,
  { mode, size }: CollageOptions,
  decoration?: Partial<ImageDecoration>,
): Tile {
  if (
    ![layer.width, layer.height, layer.rotation].every(Number.isFinite) ||
    layer.width <= 0 ||
    layer.height <= 0
  )
    throw Error('图片尺寸或旋转角度无效，无法拼图')
  const angle = rotation(layer.rotation)
  const half = rotatedHalfExtents(layer.width, layer.height, 0, angle)
  const extent =
    mode === 'horizontal' ? half.y : mode === 'vertical' ? half.x : Math.max(half.x, half.y)
  const scale = size / 2 / extent
  const width = layer.width * scale
  const height = layer.height * scale
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0)
    throw Error('图片比例超出可拼图范围')
  const next = { ...layer, width, height }
  if (decoration) {
    const merged = { ...layer.decoration, ...decoration }
    next.decoration = sameDecoration(merged) ? undefined : merged
  }
  return { layer: next, bounds: visibleBounds(next, angle) }
}

function placed({ layer, bounds }: Tile, left: number, top: number): Layer {
  return { ...layer, x: left - bounds.left, y: top - bounds.top }
}

function arrangeStrip(tiles: Tile[], { mode, gap, margin }: CollageOptions) {
  const horizontal = mode === 'horizontal'
  const cross = Math.max(...tiles.map(({ bounds }) => (horizontal ? bounds.height : bounds.width)))
  let cursor = margin
  const layers = tiles.map((tile) => {
    const { width, height } = tile.bounds
    const crossStart = margin + (cross - (horizontal ? height : width)) / 2
    const result = horizontal ? placed(tile, cursor, crossStart) : placed(tile, crossStart, cursor)
    cursor += (horizontal ? width : height) + gap
    return result
  })
  const run = cursor - gap + margin
  const crossSize = cross + 2 * margin
  return { layers, width: horizontal ? run : crossSize, height: horizontal ? crossSize : run }
}

function arrangeGrid(tiles: Tile[], { mode, size, gap, margin }: CollageOptions) {
  const columns = mode === 'nine' ? 3 : Math.ceil(Math.sqrt(tiles.length))
  const rows = mode === 'nine' ? 3 : Math.ceil(tiles.length / columns)
  const cell = roundUp(
    Math.max(size, ...tiles.map(({ bounds }) => Math.max(bounds.width, bounds.height))),
  )
  const step = cell + gap
  const layers = tiles.map((tile, index) =>
    placed(
      tile,
      margin + (index % columns) * step + (cell - tile.bounds.width) / 2,
      margin + Math.floor(index / columns) * step + (cell - tile.bounds.height) / 2,
    ),
  )
  return {
    layers,
    width: columns * cell + (columns - 1) * gap + 2 * margin,
    height: rows * cell + (rows - 1) * gap + 2 * margin,
  }
}

function roundUp(value: number) {
  // Scaling to an exact target can leave a sub-nanopixel rounding residue.
  return Math.abs(value - Math.round(value)) < 1e-9 ? Math.round(value) : Math.ceil(value)
}

function integerInRange(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max
}

/** Position layers in document order. Every coordinate is in artboard pixels. */
export function collageLayout(layers: readonly Layer[], options: CollageOptions) {
  if (!canCollage(layers)) throw Error('请选择 2–100 张可见、未锁定、未成组的图片')
  const { mode, size, gap, margin } = options
  if (mode === 'nine' && layers.length > 9) throw Error('九宫格最多容纳 9 张图片')
  if (
    !['horizontal', 'vertical', 'grid', 'nine'].includes(mode) ||
    !integerInRange(size, 32, 2048) ||
    !integerInRange(gap, 0, 512) ||
    !integerInRange(margin, 0, 512)
  )
    throw Error('拼图尺寸须为 32–2048 的整数，间距与留白须为 0–512 的整数')
  const donor = options.unifyDecoration ? sharedDecoration(layers[0]) : undefined
  const tiles = layers.map((layer) => scaleTile(layer, options, donor))
  const result =
    mode === 'horizontal' || mode === 'vertical'
      ? arrangeStrip(tiles, options)
      : arrangeGrid(tiles, options)
  const width = roundUp(result.width)
  const height = roundUp(result.height)
  if (
    !integerInRange(width, 1, 8192) ||
    !integerInRange(height, 1, 8192) ||
    width * height > 33554432
  )
    throw Error('拼图超出画布上限（边长 8192、总计 33554432 像素），请减小尺寸、间距或留白')
  return { layers: result.layers, width, height }
}
