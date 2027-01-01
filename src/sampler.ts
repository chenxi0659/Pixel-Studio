import { needsTiledPng } from './memory'
import { drawProject } from './composite'
import type { PixelSample, Project, UV } from './model'

export function samplePosition(project: Project, point: UV) {
  const x = Math.floor(point.x),
    y = Math.floor(point.y)
  return x >= 0 && x < project.width && y >= 0 && y < project.height ? { x, y } : null
}

// Cache the composite on small boards. Large boards rasterize just the
// requested tile. Match the PNG backend for consistent alpha rounding.
export function createSampler() {
  let source: Project | undefined
  let ctx: CanvasRenderingContext2D | undefined
  let tiled = false
  let tile: ImageData | undefined
  let left = 0,
    top = 0
  function dispose() {
    if (ctx) ctx.canvas.width = ctx.canvas.height = 0
    source = ctx = tile = undefined
  }
  function read(project: Project, point: UV): PixelSample | null {
    if (project !== source) dispose()
    const position = samplePosition(project, point)
    if (!position) return null
    const { x, y } = position
    try {
      if (!ctx) {
        const canvas = document.createElement('canvas')
        tiled =
          project.width * project.height > 4_000_000 ||
          Math.max(project.width, project.height) > 16384
        canvas.width = tiled ? 64 : project.width
        canvas.height = tiled ? 64 : project.height
        const context =
          tiled && needsTiledPng(project.width, project.height)
            ? canvas.getContext('2d', { willReadFrequently: true })
            : canvas.getContext('2d')
        if (!context) throw Error('无法创建取色缓冲，请减小画板尺寸')
        ctx = context
        if (!tiled) drawProject(ctx, project)
        source = project
      }
      if (ctx.isContextLost()) throw Error('取色缓冲已丢失，请重试')
      if (!tile || x < left || y < top || x >= left + tile.width || y >= top + tile.height) {
        left = Math.max(0, x - 32)
        top = Math.max(0, y - 32)
        if (tiled) {
          ctx.resetTransform()
          ctx.clearRect(0, 0, 64, 64)
          ctx.translate(-left, -top)
          drawProject(ctx, project, { a: 1, d: 1, e: -left, f: -top })
        }
        tile = ctx.getImageData(
          tiled ? 0 : left,
          tiled ? 0 : top,
          Math.min(64, project.width - left),
          Math.min(64, project.height - top),
        )
      }
      const i = ((y - top) * tile.width + x - left) * 4
      const alpha = tile.data[i + 3]
      const hex = alpha
        ? '#' +
          Array.from(tile.data.subarray(i, i + 3), (v) => v.toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase()
        : '#000000'
      return { x, y, hex, alpha }
    } catch (error) {
      dispose()
      throw error
    }
  }
  return { read, dispose }
}
