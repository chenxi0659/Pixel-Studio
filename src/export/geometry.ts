import { sizeError } from '../core/size'
import type { PngExportOptions, Project } from '../model'

type Board = Pick<Project, 'width' | 'height'>

export function exportError(board: Board, { width, height, region }: PngExportOptions) {
  if (region) {
    const { x, y, width: w, height: h } = region
    if (![x, y].every(Number.isInteger) || x < 0 || y < 0)
      return '区域 X 和 Y 须为从 0 开始的整数'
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
  const scale = fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy)
  const scaleX = fit === 'stretch' ? sx : scale
  const scaleY = fit === 'stretch' ? sy : scale
  const left = (width - source.width * scaleX) / 2
  const top = (height - source.height * scaleY) / 2
  return { source, scaleX, scaleY, left, top }
}
