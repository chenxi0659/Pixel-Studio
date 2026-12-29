import { imageOwners, redactionKey, resolveRedaction, selectionUnitKey } from '../core/references'
import { canEditGroupMember, expandGroupSelection } from '../core/selection'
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
      (layer) =>
        moving.has(layer.id) &&
        (layer.preset || layer.redactions?.some((r) => r.layerState?.locked)),
    )
  const duplicateBlocked = blocked || (!!child && !child.source.visible)
  return { child, moving, blocked, deleteBlocked, duplicateBlocked }
}

export function hasHiddenRedactions(layer: Layer): boolean {
  if (layer.preset)
    return imageOwners(layer).some(
      (image) =>
        image.visible && image.opacity > 0 && image.redactions?.some((r) => r.layerState?.hidden),
    )
  return !!layer.redactions?.some((r) => r.layerState?.hidden)
}

/** A one-step move starts past the outermost selected member. Moving to an edge
 * also closes gaps when part of a non-contiguous selection is already there. */
export function contextActions(layers: Layer[], ids: string[], hit: string) {
  const actions = layerActions(layers, ids)
  const { child, moving, blocked } = actions
  const picked = new Set(ids)
  const targets = layers.filter((l) => picked.has(l.id))
  const items = layers.filter((l) => moving.has(l.id))
  const units = new Set(items.map(selectionUnitKey)).size
  const allowGroup = !blocked && !items.some((l) => l.preset)
  const member = items.find((l) => l.id === hit)
  const group = member?.groupId
  const regions = child?.source.redactions
  const others = layers.filter((l) => !moving.has(l.id))
  function edge(top: boolean) {
    if (blocked) return
    if (child && regions) {
      const dest = regions[top ? regions.length - 1 : 0]
      if (child.value !== dest) return redactionKey(child.sourceId, dest.id)
    } else if (others.length && items.length) {
      const offset = top ? others.length : 0
      if (items.some((l, index) => layers[offset + index] !== l))
        return others[top ? others.length - 1 : 0].id
    }
  }
  return {
    ...actions,
    targets,
    units,
    canGroup: allowGroup && units > 1 && items.every((l) => l.visible === items[0].visible),
    canUngroup: allowGroup && items.some((l) => l.groupId),
    canEdit: canEditGroupMember(layers, member),
    inline: !!group && targets.length === 1 && items.length > 1,
    canRaise:
      !blocked &&
      (child
        ? !!regions?.[child.index + 1]
        : !!items.length && !moving.has(layers[layers.length - 1].id)),
    canLower: !blocked && (child ? child.index > 0 : !!items.length && !moving.has(layers[0].id)),
    top: edge(true),
    bottom: edge(false),
  }
}
