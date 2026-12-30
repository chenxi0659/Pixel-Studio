import type { ExportRegion, Project, UV } from '../model'

export type RegionHandle = 'new' | 'move' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function newSpan(start: number, end: number, limit: number) {
  const low = clamp(Math.round(Math.min(start, end)), 0, limit - 1)
  const high = clamp(Math.round(Math.max(start, end)), low + 1, limit)
  return [low, high - low] as const
}

/** Pass the valid region at pointer-down and both points in unrounded board pixels. */
export function dragRegion(
  board: Pick<Project, 'width' | 'height'>,
  region: ExportRegion,
  handle: RegionHandle,
  start: UV,
  end: UV,
): ExportRegion {
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return region
  if (handle === 'new') {
    const [x, width] = newSpan(start.x, end.x, board.width)
    const [y, height] = newSpan(start.y, end.y, board.height)
    return { x, y, width, height }
  }

  // Round the displacement once so an off-centre grab does not snap the edge to the pointer.
  const dx = Math.round(end.x - start.x)
  const dy = Math.round(end.y - start.y)
  const { x, y, width, height } = region
  if (handle === 'move') {
    return {
      x: clamp(x + dx, 0, board.width - width),
      y: clamp(y + dy, 0, board.height - height),
      width,
      height,
    }
  }

  const left = handle.includes('w') ? clamp(x + dx, 0, x + width - 1) : x
  const top = handle.includes('n') ? clamp(y + dy, 0, y + height - 1) : y
  const right = handle.includes('e') ? clamp(x + width + dx, x + 1, board.width) : x + width
  const bottom = handle.includes('s') ? clamp(y + height + dy, y + 1, board.height) : y + height
  return { x: left, y: top, width: right - left, height: bottom - top }
}
