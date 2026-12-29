import { resolveRedaction } from '../core/references'
import { expandGroupSelection } from '../core/selection'
import type { Layer } from '../model'

export const effectNames = { solid: '纯色遮挡', pixelate: '马赛克', blur: '模糊' } as const

/** The menu and layer list must operate on the same selection, including inline group edits. */
export function layerActions(layers: Layer[], ids: string[]) {
  const child = ids.length === 1 ? resolveRedaction(layers, ids[0]) : undefined
  const moving = new Set(child ? [] : expandGroupSelection(layers, ids))
  const blocked = child
    ? child.locked || !!child.source.locked
    : layers.some((layer) => moving.has(layer.id) && layer.locked)
  const deleteBlocked =
    blocked ||
    layers.some(
      (layer) => moving.has(layer.id) && layer.redactions?.some((r) => r.layerState?.locked),
    )
  const duplicateBlocked = blocked || (!!child && !child.source.visible)
  return { child, moving, blocked, deleteBlocked, duplicateBlocked }
}

export function hasHiddenRedactions(layer: Layer) {
  return !!layer.redactions?.some((r) => r.layerState?.hidden)
}
