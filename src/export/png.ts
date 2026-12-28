import { drawProject } from '../composite'
import { checkSize } from '../core/store'
import type { Project } from '../model'

// This renderer has no viewport, editor controls or screen-density multiplier.
export async function renderPng(
  project: Project,
  { width, height }: Pick<Project, 'width' | 'height'> = project,
): Promise<Blob> {
  checkSize(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建画布，请减小尺寸后重试')
    ctx.scale(width / project.width, height / project.height)
    drawProject(ctx, project)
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
