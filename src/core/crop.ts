import type { Crop, Layer } from '../model'
export const whole: Crop = { x: 0, y: 0, width: 1, height: 1 }
export function validCrop(c: Crop) {
  return (
    [c.x, c.y, c.width, c.height].every(Number.isFinite) &&
    c.x >= -1e-8 &&
    c.y >= -1e-8 &&
    c.width > 0 &&
    c.height > 0 &&
    c.x + c.width <= 1 + 1e-8 &&
    c.y + c.height <= 1 + 1e-8
  )
}
// A source point is mirrored before rotation; the crop centre follows the same transform.
function offset(l: Layer, c: Crop, w: number, h: number) {
  const angle = (l.rotation * Math.PI) / 180
  const dx = (c.x + c.width / 2 - 0.5) * w * (l.flipX ? -1 : 1)
  const dy = (c.y + c.height / 2 - 0.5) * h * (l.flipY ? -1 : 1)
  return {
    x: dx * Math.cos(angle) - dy * Math.sin(angle),
    y: dx * Math.sin(angle) + dy * Math.cos(angle),
  }
}
export function fullFrame(layer: Layer): Layer {
  const c = layer.crop ?? whole,
    width = layer.width / c.width,
    height = layer.height / c.height
  const d = offset(layer, c, width, height)
  return { ...layer, x: layer.x - d.x, y: layer.y - d.y, width, height, crop: undefined }
}
export function cropFrame(full: Layer, crop: Crop): Layer {
  const d = offset(full, crop, full.width, full.height)
  return {
    ...full,
    x: full.x + d.x,
    y: full.y + d.y,
    width: full.width * crop.width,
    height: full.height * crop.height,
    crop,
  }
}
export function fitRatio(full: Layer, c: Crop, ratio: number): Crop {
  const r = (ratio * full.height) / full.width
  const width = Math.min(c.width, c.height * r),
    height = Math.min(c.height, c.width / r)
  return { x: c.x + (c.width - width) / 2, y: c.y + (c.height - height) / 2, width, height }
}
