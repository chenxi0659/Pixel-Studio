import type { Annotation, Layer, Marker, RedactionLayer, TextData } from '../model'

type Content =
  | { kind: 'image'; value: string }
  | { kind: 'text'; value: TextData }
  | { kind: 'annotation'; value: Annotation }
  | { kind: 'marker'; value: Marker }

type Variants = Partial<Record<'assetId' | 'text' | 'annotation' | 'marker', unknown>>

/** V1 stores exactly one payload. An explicitly undefined field is absent in JSON. */
export function layerKind(layer: Variants): Content['kind'] | null {
  const image = layer.assetId !== undefined
  const text = layer.text !== undefined
  const annotation = layer.annotation !== undefined
  const marker = layer.marker !== undefined
  if (Number(image) + Number(text) + Number(annotation) + Number(marker) !== 1) return null
  return image ? 'image' : text ? 'text' : annotation ? 'annotation' : 'marker'
}

/** Present a validated layer to renderers without persisting a second type field. */
export function layerContent(layer: Layer): Content {
  const kind = layerKind(layer)
  if (kind === 'image' && layer.assetId) return { kind, value: layer.assetId }
  if (kind === 'text' && layer.text) return { kind, value: layer.text }
  if (kind === 'annotation' && layer.annotation) return { kind, value: layer.annotation }
  if (kind === 'marker' && layer.marker) return { kind, value: layer.marker }
  throw Error('无效的图层类型')
}

export function isImageLayer(layer?: Layer): layer is Layer & { assetId: string } {
  return !!layer?.assetId && layerKind(layer) === 'image'
}

// Persisted IDs never contain ':'. No allocation or rewriting of legacy IDs on open.
export function redactionKey(sourceId: string, localId: string) {
  return `redaction:${sourceId}:${localId}`
}

function child(source: RedactionLayer['source'], index: number): RedactionLayer {
  const value = source.redactions![index]
  return {
    kind: 'redaction',
    id: redactionKey(source.id, value.id),
    sourceId: source.id,
    source,
    value,
    index,
    visible: !value.layerState?.hidden,
    locked: !!value.layerState?.locked,
  }
}

export function redactionLayers(source: Layer): RedactionLayer[] {
  if (!isImageLayer(source) || !source.redactions) return []
  return source.redactions.map((_, index) => child(source, index))
}

export function resolveRedaction(
  layers: readonly Layer[],
  id?: string | null,
): RedactionLayer | undefined {
  if (!id?.startsWith('redaction:')) return
  const parts = id.split(':')
  if (parts.length !== 3) return
  const source = layers.find((layer) => layer.id === parts[1])
  if (!isImageLayer(source)) return
  const index = source.redactions?.findIndex((r) => r.id === parts[2]) ?? -1
  return index < 0 ? undefined : child(source, index)
}

/** Include hidden/off-board layers and retain first-use order for the V1 manifest. */
export function collectAssetIds(layers: readonly Layer[], into = new Set<string>()) {
  for (const layer of layers) if (isImageLayer(layer)) into.add(layer.assetId)
  return into
}

// V1 permits a standalone layer and a group to have identical identifiers.
export function selectionUnitKey(layer: Layer) {
  return layer.groupId ? `group:${layer.groupId}` : `layer:${layer.id}`
}
