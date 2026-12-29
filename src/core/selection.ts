import type { Layer } from '../model'

/** Legacy V1 groups can mix visibility and lock states. Never target only part of a group. */
export function blockedGroupIds(layers: readonly Layer[]) {
  const blocked = new Set<string>()
  for (const layer of layers) {
    if (layer.groupId && (layer.locked || !layer.visible)) blocked.add(layer.groupId)
  }
  return blocked
}

/** Legacy groups can have just one member, or contain hidden or locked siblings. */
export function canEditGroupMember(layers: readonly Layer[], member?: Layer) {
  if (!member?.groupId) return false
  let sibling = false
  for (const layer of layers) {
    if (layer.groupId !== member.groupId) continue
    if (layer.locked || !layer.visible) return false
    if (layer.id !== member.id) sibling = true
  }
  return sibling
}

export function editableLayerIds(layers: readonly Layer[]) {
  const blocked = blockedGroupIds(layers)
  return layers
    .filter((l) => l.visible && !l.locked && !(l.groupId && blocked.has(l.groupId)))
    .map((l) => l.id)
}

/** Selecting one member of a group still targets the whole group for structural commands. */
export function expandGroupSelection(layers: Layer[], ids: string[]): string[] {
  if (!ids.length) return []
  const byId = new Map<string, Layer>()
  const groups = new Map<string, string[]>()
  for (const layer of layers) {
    byId.set(layer.id, layer)
    if (!layer.groupId) continue
    const members = groups.get(layer.groupId)
    if (members) members.push(layer.id)
    else groups.set(layer.groupId, [layer.id])
  }
  const result = new Set<string>()
  for (const id of ids) {
    const l = byId.get(id)
    if (!l) continue
    if (l.groupId && !result.has(id))
      for (const member of groups.get(l.groupId) ?? []) result.add(member)
    // The last explicitly selected member stays primary, even inside a group.
    result.delete(id)
    result.add(id)
  }
  return [...result]
}

/** Layers are ordered bottom to top. Removal already includes entire target groups. */
export function selectionAfterRemoval(
  layers: Layer[],
  selectedIds: string[],
  removed: ReadonlySet<string>,
): string[] {
  if (!selectedIds.some((id) => removed.has(id))) return selectedIds

  // A candidate's group can have a locked or hidden member even above the deletion.
  const blocked = blockedGroupIds(layers)
  let highest = layers.length - 1
  while (highest >= 0 && !removed.has(layers[highest].id)) highest--
  for (let i = highest - 1; i >= 0; i--) {
    const { id, locked, visible, groupId } = layers[i]
    if (removed.has(id) || locked || !visible || (groupId && blocked.has(groupId))) continue
    return groupId ? expandGroupSelection(layers, [id]) : [id]
  }
  return []
}
