import { drawProject } from '../composite'
import type { PngExportOptions, Project } from '../model'
import { exportGeometry } from './geometry'
import { exportSelection } from './selection'

// This renderer has no viewport, editor controls or screen-density multiplier.
export async function renderPng(
  project: Project,
  options: PngExportOptions = project,
): Promise<Blob> {
  if (options.selectedIds) {
    const selection = exportSelection(project, options.selectedIds)
    if (!selection) throw new Error('画板内没有可导出的选中对象')
    project = { ...project, layers: selection.layers }
    options = { ...options, region: selection.region }
  }
  const { source, scaleX, scaleY, left, top } = exportGeometry(project, options)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = options.width
    canvas.height = options.height
    const ctx = canvas.getContext('2d')
    if (!ctx || ctx.isContextLost()) throw new Error('无法创建画布，请减小尺寸后重试')
    if (options.fit === 'contain') {
      // Content outside the source (including off-board layers) must not enter the margins.
      ctx.beginPath()
      ctx.rect(left, top, source.width * scaleX, source.height * scaleY)
      ctx.clip()
    }
    ctx.setTransform(scaleX, 0, 0, scaleY, left - source.x * scaleX, top - source.y * scaleY)
    drawProject(ctx, project)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob && !ctx.isContextLost()
            ? resolve(blob)
            : reject(new Error('PNG 编码失败，请减小输出尺寸')),
        'image/png',
      ),
    )
  } finally {
    canvas.width = canvas.height = 0
  }
}
