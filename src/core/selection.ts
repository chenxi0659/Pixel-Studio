import type { Layer } from '../model'

/** Selecting one member of a group still targets the whole group for structural commands. */
export function expandGroupSelection(layers: Layer[], ids: string[]): string[] {
  const byId = new Map(layers.map((l) => [l.id, l]))
  const result = new Set<string>()
  for (const id of ids) {
    const l = byId.get(id)
    if (!l) continue
    if (l.groupId && !result.has(id))
      for (const other of layers) if (other.groupId === l.groupId) result.add(other.id)
    result.delete(id)
    result.add(id)
  }
  return [...result]
}
