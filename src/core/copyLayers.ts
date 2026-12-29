import type { Layer } from '../model'
import { MAX_COORDINATE } from './size'

/** Reserve both sides of a paste, including objects cut from a different document. */
export function objectIdAllocator(...batches: (readonly Layer[])[]) {
  const reserved = new Set<string>()
  for (const layers of batches) {
    for (const layer of layers) {
      reserved.add(layer.id)
      if (layer.groupId) reserved.add(layer.groupId)
      if (layer.redactions) for (const region of layer.redactions) reserved.add(region.id)
    }
  }
  return () => {
    for (let attempt = 0; attempt < 16; attempt++) {
      const id = crypto.randomUUID()
      if (reserved.has(id)) continue
      reserved.add(id)
      return id
    }
    throw Error('无法分配唯一的对象标识，请重试')
  }
}

export function copyLayers(
  sources: readonly Layer[],
  destination: readonly Layer[],
  mode: 'duplicate' | 'paste',
): Layer[] {
  const allocate = objectIdAllocator(destination, sources)
  const groups = new Map<string, string>()
  // Keep relative positions even when one member is at the V1 coordinate limit.
  const offset = (axis: 'x' | 'y') => sources.some((l) => l[axis] + 24 > MAX_COORDINATE) ? 0 : 24
  const dx = offset('x')
  const dy = offset('y')
  return sources.map((source) => {
    // Clone each owner separately: old V1 layers can even share the same region array.
    const copy = structuredClone(source)
    copy.id = allocate()
    if (source.groupId) {
      const groupId = groups.get(source.groupId) ?? allocate()
      groups.set(source.groupId, groupId)
      copy.groupId = groupId
    }
    // Region IDs are local to the source image; two images may both own a region 'r'.
    if (copy.redactions) for (const region of copy.redactions) region.id = allocate()
    copy.x += dx
    copy.y += dy
    if (mode === 'duplicate') {
      copy.name += ' 副本'
      copy.locked = false
    }
    return copy
  })
}
