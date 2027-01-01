import { checkRasterSize, needsTiledPng } from '../memory'
import { tiledPng, type ExportTask } from './tiledPng'
import { ensureProjectFonts } from '../fonts'
import { drawProject } from '../composite'
import type { ExportOptions, Project } from '../model'
import { rotatedHalfExtents, rotation } from '../core/bounds'
import { isImageLayer, resolveRedaction } from '../core/references'
import { defaultQuality, exportFormats } from './formats'
import { exportGeometry } from './geometry'
import { exportSelection, hiddenCoverError } from './selection'

// This renderer has no viewport, editor controls or screen-density multiplier.
export async function renderImage(
  project: Project,
  options: ExportOptions = { width: project.width, height: project.height },
  task?: ExportTask,
): Promise<Blob> {
  if (options.selectedIds) {
    if (options.selectedIds.some((id) => resolveRedaction(project.layers, id)))
      throw new Error('无法单独导出打码层，请选中来源图片')
    const selection = exportSelection(project, options.selectedIds)
    if (!selection) throw new Error('画板内没有可导出的选中对象')
    project = { ...project, layers: selection.layers }
    options = { ...options, region: selection.region }
  }
  const { source, scaleX, scaleY, left, top } = exportGeometry(project, options)
  // All formats and clipboard PNG share this guard. Selection already includes
  // the complete child stack of each source, never just the selected covers.
  const blocked = hiddenCoverError(project.layers)
  if (blocked) throw new Error(blocked)
  await ensureProjectFonts(project)
  const { format = 'png', quality = defaultQuality } = options
  const { name, mime } = exportFormats[format]
  const { width, height } = options
  checkRasterSize(width, height)
  const tiled = format === 'png' && needsTiledPng(width, height)
  // Compute conservative output bounds once, after the full privacy check.
  // Custom mask curves and inner zoom may extend beyond the nominal frame.
  // Shadows, presets and other content can paint beyond that frame.
  const bounds = tiled
    ? project.layers.map((layer) => {
        if (!isImageLayer(layer) || layer.decoration || layer.mask) return null
        const half = rotatedHalfExtents(layer.width, layer.height, 0, rotation(layer.rotation))
        const cx = left + (layer.x - source.x) * scaleX
        const cy = top + (layer.y - source.y) * scaleY
        const dx = half.x * scaleX + 2
        const dy = half.y * scaleY + 2
        return { left: cx - dx, right: cx + dx, top: cy - dy, bottom: cy + dy }
      })
    : null
  function draw(ctx: CanvasRenderingContext2D, x = 0, y = 0) {
    if (format === 'jpeg') {
      // Flatten the entire output, including any bars outside the content clip.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
    }
    if (options.fit === 'contain') {
      // Content outside the source (including off-board layers) must not enter the margins.
      ctx.beginPath()
      ctx.rect(left - x, top - y, source.width * scaleX, source.height * scaleY)
      ctx.clip()
    }
    const e = left - x - source.x * scaleX
    const f = top - y - source.y * scaleY
    ctx.setTransform(scaleX, 0, 0, scaleY, e, f)
    const layers = bounds
      ? project.layers.filter((_, i) => {
          const b = bounds[i]
          return (
            !b ||
            (b.right >= x &&
              b.bottom >= y &&
              b.left <= x + ctx.canvas.width &&
              b.top <= y + ctx.canvas.height)
          )
        })
      : project.layers
    drawProject(ctx, { ...project, layers }, { a: scaleX, d: scaleY, e, f })
  }
  if (tiled) return tiledPng(width, height, draw, task)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = options.width
    canvas.height = options.height
    const ctx = canvas.getContext('2d')
    if (!ctx || ctx.isContextLost()) throw new Error('无法创建画布，请减小尺寸后重试')
    draw(ctx)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => {
          if (!blob?.size || ctx.isContextLost()) {
            reject(new Error(`${name} 编码失败，请减小输出尺寸`))
          } else if (blob.type !== mime) {
            // Unsupported canvas encoders can silently return PNG bytes.
            reject(new Error(`当前环境不支持 ${name} 编码，请更换导出格式`))
          } else resolve(blob)
        },
        mime,
        format === 'png' ? undefined : quality / 100,
      ),
    )
  } finally {
    canvas.width = canvas.height = 0
  }
}
