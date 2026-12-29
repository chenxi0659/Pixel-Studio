import { drawLayer } from './render'
import type { Project } from './model'
import type { BoardTransform } from './presetRender'

// The caller sets the board-to-output transform; sampling uses the identity matrix.
export function drawProject(
  ctx: CanvasRenderingContext2D,
  { layers }: Project,
  board?: BoardTransform,
) {
  ctx.imageSmoothingQuality = 'high'
  for (const layer of layers) {
    if (!layer.visible || !layer.opacity) continue
    ctx.save()
    try {
      if (layer.preset) board ??= ctx.getTransform()
      else {
        ctx.translate(layer.x, layer.y)
        ctx.rotate((layer.rotation * Math.PI) / 180)
      }
      ctx.globalAlpha = layer.opacity
      drawLayer(ctx, layer, board)
    } finally {
      ctx.restore()
    }
  }
  if (ctx.isContextLost()) throw new Error('画板合成失败，请减小画板尺寸')
}
