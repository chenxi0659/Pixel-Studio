import { drawLayer } from './render'
import { getAsset } from './assets'
import type { Project } from './model'

// The caller sets the board-to-output transform; sampling uses the identity matrix.
export function drawProject(ctx: CanvasRenderingContext2D, { layers }: Project) {
  ctx.imageSmoothingQuality = 'high'
  for (const layer of layers) {
    if (!layer.visible || !layer.opacity) continue
    const image = layer.assetId ? getAsset(layer.assetId).image : null
    ctx.save()
    ctx.translate(layer.x, layer.y)
    ctx.rotate((layer.rotation * Math.PI) / 180)

    ctx.globalAlpha = layer.opacity
    drawLayer(ctx, layer, image)
    ctx.restore()
  }
  if (ctx.isContextLost()) throw new Error('画板合成失败，请减小画板尺寸')
}
