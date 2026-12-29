import type { Layer } from './model'
import { isImageLayer } from './core/references'

export function canCollage(layers: readonly Layer[]) {
  return (
    layers.length >= 2 &&
    layers.length <= 100 &&
    layers.every((layer) => isImageLayer(layer) && layer.visible && !layer.locked && !layer.groupId)
  )
}
