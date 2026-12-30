import { normalizeDecoration } from '../decoration'
import type { Layer } from '../model'

export type Bounds = { left: number; top: number; width: number; height: number }
type Rotation = { cos: number; sin: number }

export function rotation(angle: number): Rotation {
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

export function rotatedHalfExtents(
  width: number,
  height: number,
  radius: number,
  { cos, sin }: Rotation,
) {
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

/** Image frame including visible decoration, relative to its centre in board axes. */
export function visibleBounds(layer: Layer, angle = rotation(layer.rotation)): Bounds {
  const d = normalizeDecoration(layer.decoration ?? {})
  const shadow = d.shadow && d.shadowOpacity > 0
  const padding = d.background !== 'none' || d.borderWidth || shadow || d.tape ? d.padding : 0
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
