import { sizeError } from '../core/size'
import type { PngExportOptions, Project } from '../model'

type Board = Pick<Project, 'width' | 'height'>

export function exportError(board: Board, { width, height, region }: PngExportOptions) {
  if (region) {
    const { x, y, width: w, height: h } = region
    if (![x, y].every(Number.isInteger) || x < 0 || y < 0) return '区域 X 和 Y 须为从 0 开始的整数'
    if (![w, h].every(Number.isInteger) || w < 1 || h < 1) return '区域宽高须为正整数'
    if (x + w > board.width || y + h > board.height)
      return `区域超出画板范围（${board.width} × ${board.height} px）`
  }
  return sizeError(width, height)
}

/** Map the requested board rectangle to the output in one pass, without a 1× bitmap. */
export function exportGeometry(board: Board, options: PngExportOptions) {
  const error = exportError(board, options)
  if (error) throw new Error(error)
  const { width, height, fit = 'stretch' } = options
  const source = options.region ?? { x: 0, y: 0, width: board.width, height: board.height }
  const sx = width / source.width
  const sy = height / source.height
  if (fit === 'stretch') return { source, scaleX: sx, scaleY: sy, left: 0, top: 0 }
  if (fit === 'contain') {
    // Clip and render onto the same whole pixels. Fractional clipping can leak
    // an adjacent layer's already antialiased decoration into a blank margin.
    const w = sx <= sy ? width : Math.max(1, Math.round((source.width * height) / source.height))
    const h = sx >= sy ? height : Math.max(1, Math.round((source.height * width) / source.width))
    return {
      source,
      scaleX: w / source.width,
      scaleY: h / source.height,
      left: Math.floor((width - w) / 2),
      top: Math.floor((height - h) / 2),
    }
  }
  const scale = Math.max(sx, sy)
  const left = (width - source.width * scale) / 2
  const top = (height - source.height * scale) / 2
  return { source, scaleX: scale, scaleY: scale, left, top }
}
