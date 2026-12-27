import type { Layer } from './model'

export function canCollage(layers: readonly Layer[]) {
  return (
    layers.length >= 2 &&
    layers.length <= 100 &&
    layers.every((layer) => !!layer.assetId && layer.visible && !layer.locked && !layer.groupId)
  )
}
