import { util, type TMat2D } from 'fabric'
import type { Layer, View } from '../model'

type XY = { x: number; y: number }

// All pointer coordinates are CSS pixels. Fabric scales its backing store for DPR.
export const toViewport = (p: XY, view: View) => ({
  x: p.x * view.zoom + view.x,
  y: p.y * view.zoom + view.y,
})
export const toProject = (p: XY, view: View) => ({
  x: (p.x - view.x) / view.zoom,
  y: (p.y - view.y) / view.zoom,
})
export function zoomAt(anchor: XY, view: View, requested: number, minimum = 0.02): View {
  const zoom = Math.max(minimum, Math.min(16, requested))
  const point = toProject(anchor, view)
  return { zoom, x: anchor.x - point.x * zoom, y: anchor.y - point.y * zoom }
}
export function placement(layer: Layer, width: number, height: number) {
  return { angle: layer.rotation, scaleX: layer.width / width, scaleY: layer.height / height }
}
// Convert original image pixels (top left origin) to document pixels.
export function imageMatrix(layer: Layer, width: number, height: number): TMat2D {
  return util.multiplyTransformMatrices(
    util.composeMatrix({
      ...placement(layer, width, height),
      translateX: layer.x,
      translateY: layer.y,
    }),
    util.createTranslateMatrix(-width / 2, -height / 2),
  )
}
