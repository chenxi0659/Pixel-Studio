import type { Layer, Redaction, RedactionChange, RedactionLayer, Region } from '../model'
import { whole } from './crop'
import { objectIdAllocator } from './copyLayers'

/** Translate the complete shape in unflipped source space, preserving brush segments. */
export function nudgeRegion({ source, value }: RedactionLayer, dx: number, dy: number): Region {
  const angle = (source.rotation * Math.PI) / 180
  const crop = source.crop ?? whole
  const zoom = source.mask ? (source.innerZoom ?? 1) : 1
  const x =
    ((dx * Math.cos(angle) + dy * Math.sin(angle)) * crop.width * (source.flipX ? -1 : 1)) /
    (source.width * zoom)
  const y =
    ((dy * Math.cos(angle) - dx * Math.sin(angle)) * crop.height * (source.flipY ? -1 : 1)) /
    (source.height * zoom)
  const limit = (delta: number, min: number, max: number) =>
    Math.abs(delta) < 1e-14 ? 0 : Math.max(-min, Math.min(1 - max, delta))
  if (value.kind === 'rect') {
    const r = value.rect
    return {
      kind: 'rect',
      rect: { ...r, x: r.x + limit(x, r.x, r.x + r.width), y: r.y + limit(y, r.y, r.y + r.height) },
    }
  }
  let left = 1,
    right = 0,
    top = 1,
    bottom = 0
  for (const p of value.points) {
    left = Math.min(left, p.x)
    top = Math.min(top, p.y)
    right = Math.max(right, p.x)
    bottom = Math.max(bottom, p.y)
  }
  const u = limit(x, left, right),
    v = limit(y, top, bottom)
  return { kind: 'brush', points: value.points.map((p) => ({ x: p.x + u, y: p.y + v })) }
}

function unchanged(a: Redaction, b: Redaction) {
  if (
    a.layerState?.hidden !== b.layerState?.hidden ||
    a.layerState?.locked !== b.layerState?.locked ||
    a.effect !== b.effect ||
    a.strength !== b.strength ||
    a.color !== b.color ||
    a.brushSize !== b.brushSize
  )
    return false
  if (a.kind === 'rect' && b.kind === 'rect')
    return (
      a.rect.x === b.rect.x &&
      a.rect.y === b.rect.y &&
      a.rect.width === b.rect.width &&
      a.rect.height === b.rect.height
    )
  return (
    a.kind === 'brush' &&
    b.kind === 'brush' &&
    a.points.length === b.points.length &&
    a.points.every((p, i) => p.x === b.points[i].x && p.y === b.points[i].y)
  )
}

/** Only flags can change on a locked or hidden child. Never accept a new owner or ID. */
export function changeRedaction(
  child: RedactionLayer,
  changes: RedactionChange,
): Layer | undefined {
  const { source, value, index } = child
  const { visible, locked, region, effect, color, strength, brushSize } = changes
  if (source.locked || (region && region.kind !== value.kind)) return
  if (
    (!source.visible || !child.visible || child.locked) &&
    [region, effect, color, strength, brushSize].some((v) => v !== undefined)
  )
    return
  const next = { ...value }
  if (region?.kind === 'rect' && next.kind === 'rect') next.rect = structuredClone(region.rect)
  if (region?.kind === 'brush' && next.kind === 'brush')
    next.points = structuredClone(region.points)
  if (effect !== undefined) next.effect = effect
  if (color !== undefined) next.color = color
  if (strength !== undefined) next.strength = strength
  if (brushSize !== undefined) next.brushSize = brushSize
  const hidden = !(visible ?? child.visible)
  const pin = locked ?? child.locked
  if (hidden || pin)
    next.layerState = { ...(hidden && { hidden: true }), ...(pin && { locked: true }) }
  else delete next.layerState
  if (unchanged(value, next)) return
  const redactions = source.redactions!.slice()
  redactions[index] = next
  return { ...source, redactions }
}

export function insertRedaction(layers: Layer[], source: Layer, item: Redaction) {
  // A cut or cross-document paste must also reserve the incoming local ID.
  const id = objectIdAllocator(layers, [{ ...source, redactions: [item] }])()
  const redactions = [...(source.redactions ?? []), { ...structuredClone(item), id }]
  return { layer: { ...source, redactions }, id }
}
