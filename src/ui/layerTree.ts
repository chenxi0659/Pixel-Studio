import { selectionUnitKey } from '../core/references'
import type { Layer } from '../model'
import { hasHiddenRedactions } from './layerActions'

export interface GroupSummary {
  id: string
  number: number
  segments: number
  count: number
  locked: number
  hidden: number
  risk: boolean
  selected: number
  containsActiveChild: boolean
}

type GroupRow = {
  kind: 'group'
  group: GroupSummary
  top: Layer
  bottom: Layer
  segment: number
}

export type LayerTreeRow = { kind: 'layer'; layer: Layer; index: number } | GroupRow

/** Preserve the stack: each contiguous run gets its own header and shares the group's totals. */
export function layerTree(
  layers: readonly Layer[],
  collapsed: ReadonlySet<string>,
  picked: ReadonlySet<string>,
  activeSourceId?: string,
): LayerTreeRow[] {
  const rows: LayerTreeRow[] = []
  const groups = new Map<string, GroupSummary>()
  let header: GroupRow | undefined
  for (let index = layers.length - 1; index >= 0; index--) {
    const layer = layers[index]
    const { groupId } = layer
    if (!groupId) {
      header = undefined
      rows.push({ kind: 'layer', layer, index })
      continue
    }
    if (header?.group.id !== groupId) {
      let group = groups.get(groupId)
      if (!group) {
        group = {
          id: groupId,
          number: groups.size + 1,
          segments: 0,
          count: 0,
          locked: 0,
          hidden: 0,
          risk: false,
          selected: 0,
          containsActiveChild: false,
        }
        groups.set(groupId, group)
      }
      group.segments++
      header = { kind: 'group', group, top: layer, bottom: layer, segment: group.segments }
      rows.push(header)
    }
    header.bottom = layer
    const { group } = header
    group.count++
    if (layer.locked) group.locked++
    if (!layer.visible) group.hidden++
    if (picked.has(layer.id)) group.selected++
    if (layer.id === activeSourceId) group.containsActiveChild = true
    group.risk ||= hasHiddenRedactions(layer)
    if (!collapsed.has(selectionUnitKey(layer))) rows.push({ kind: 'layer', layer, index })
  }
  return rows
}
