import type { Change, Layer } from '../model'
import { presetGeometry, transformPreset } from './preset'

const allowed = new Set(['x', 'y', 'width', 'height', 'opacity', 'visible', 'locked', 'name'])

/** Interpret a request in board coordinates. The parent origin is independent of the
 * centre of the current window union, especially after moving a single window. */
export function changePresetParent(layer: Layer, patch: Change, batch: boolean): Layer {
  const { preset } = layer
  if (!preset || Object.keys(patch).some((key) => !allowed.has(key)))
    throw Error('预设只支持整体平移和等比缩放，不能旋转、翻转或加入组合')
  const next = { ...layer, ...patch }
  if (patch.locked === false) next.locked = undefined
  if (Object.hasOwn(patch, 'width') || Object.hasOwn(patch, 'height')) {
    const { width, height } = patch
    if (
      width === undefined ||
      height === undefined ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    )
      throw Error('请同时提供有效的预设宽度和高度')
    const sx = width / layer.width
    const sy = height / layer.height
    if (Math.abs(sx - sy) > 16 * Number.EPSILON * Math.max(sx, sy))
      throw Error('预设只支持等比缩放')
    if (batch && (width !== layer.width || height !== layer.height))
      throw Error('请单选预设后再缩放')
  }
  if (!Number.isFinite(next.x) || !Number.isFinite(next.y)) throw Error('预设位置无效')
  const moved = transformPreset(preset, layer, next.width / layer.width, {
    x: next.x - layer.x,
    y: next.y - layer.y,
  })
  if (moved !== preset) {
    next.preset = { ...moved, background: preset.background }
    Object.assign(next, presetGeometry(next.preset))
  }
  if (
    next.preset === preset &&
    layer.name === next.name &&
    layer.visible === next.visible &&
    !!layer.locked === !!next.locked &&
    layer.opacity === next.opacity
  )
    return layer
  return next
}
