import { drawLayer } from '../render'
import { getAsset } from '../assets'
import { checkSize } from '../core/store'
import type { Project } from '../model'

// This renderer has no viewport, editor controls or screen-density multiplier.
export async function renderPng(project: Project): Promise<Blob> {
  const { width, height, layers } = project
  checkSize(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建画布，请减小尺寸后重试')
    ctx.imageSmoothingQuality = 'high'
    for (const layer of layers) {
      if (!layer.visible || !layer.opacity) continue
      const image = layer.text ? null : getAsset(layer.assetId ?? '').image
      ctx.save()
      ctx.translate(layer.x, layer.y)
      ctx.rotate((layer.rotation * Math.PI) / 180)

      ctx.globalAlpha = layer.opacity
      drawLayer(ctx, layer, image)
      ctx.restore()
    }
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('PNG 编码失败，请减小画布尺寸'))),
        'image/png',
      ),
    )
  } finally {
    canvas.width = canvas.height = 0
  }
}
