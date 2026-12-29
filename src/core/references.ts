import type { Annotation, Layer, Marker, TextData } from '../model'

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

/** Include hidden/off-board layers and retain first-use order for the V1 manifest. */
export function collectAssetIds(layers: readonly Layer[], into = new Set<string>()) {
  for (const layer of layers) if (isImageLayer(layer)) into.add(layer.assetId)
  return into
}

// V1 permits a standalone layer and a group to have identical identifiers.
export function selectionUnitKey(layer: Layer) {
  return layer.groupId ? `group:${layer.groupId}` : `layer:${layer.id}`
}
