import type { Layer } from '../model'
import { fitPresetBackground, presetGeometry } from './preset'
import { imageOwners } from './references'
import { MAX_COORDINATE } from './size'

/** Reserve both sides of a paste, including objects cut from a different document. */
export function objectIdAllocator(...batches: (readonly Layer[])[]) {
  const reserved = new Set<string>()
  function reserve(layer: Layer) {
    reserved.add(layer.id)
    if (layer.groupId) reserved.add(layer.groupId)
    if (layer.redactions) for (const region of layer.redactions) reserved.add(region.id)
  }
  for (const layers of batches) {
    for (const layer of layers) {
      reserve(layer)
      if (!layer.preset) continue
      for (const window of layer.preset.windows) reserved.add(window.id)
      for (const image of imageOwners(layer)) reserve(image)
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

function positionCopies(copies: Layer[]) {
  function place(dx: number, dy: number) {
    return copies.map((layer) => {
      const { preset } = layer
      if (!preset) return { ...layer, x: layer.x + dx, y: layer.y + dy }
      const moved = { ...preset, x: preset.x + dx, y: preset.y + dy }
      if (moved.background.kind === 'image') fitPresetBackground(moved, moved.background.image)
      return { ...layer, preset: moved, ...presetGeometry(moved) }
    })
  }

  // Use one translation for the batch. A valid centre can still put a projected
  // edge or a detached picture out of range, or lose source coordinate precision.
  for (const [dx, dy] of [
    [24, 24],
    [24, 0],
    [0, 24],
  ]) {
    if (copies.some((l) => l.x + dx > MAX_COORDINATE || l.y + dy > MAX_COORDINATE)) continue
    try {
      return place(dx, dy)
    } catch {
      // Try the remaining axes. An invalid unshifted preset must still fail.
    }
  }
  return place(0, 0)
}

export function copyLayers(
  sources: readonly Layer[],
  destination: readonly Layer[],
  mode: 'duplicate' | 'paste',
): Layer[] {
  const allocate = objectIdAllocator(destination, sources)
  const groups = new Map<string, string>()
  // Separate structured clones break aliases between owners of a shared region array.
  function cloneOwner<T extends Layer>(source: T): T {
    const copy = structuredClone(source)
    copy.id = allocate()
    if (source.groupId) {
      const groupId = groups.get(source.groupId) ?? allocate()
      groups.set(source.groupId, groupId)
      copy.groupId = groupId
    }
    if (copy.redactions) for (const region of copy.redactions) region.id = allocate()
    return copy
  }

  const copies = sources.map((source) => {
    const { preset } = source
    const copy = cloneOwner(preset ? { ...source, preset: undefined } : source)
    if (preset) {
      const { background } = preset
      copy.preset = {
        ...preset,
        backgroundFrame: { ...preset.backgroundFrame },
        background:
          background.kind === 'image'
            ? { kind: 'image', image: cloneOwner(background.image) }
            : { ...background },
        windows: preset.windows.map(({ frame, image }) => ({
          id: allocate(),
          frame: { ...frame },
          image: cloneOwner(image),
        })),
      }
    }
    if (mode === 'duplicate') {
      copy.name += ' 副本'
      copy.locked = false
    }
    return copy
  })
  return positionCopies(copies)
}
