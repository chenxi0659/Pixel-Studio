import { arrowOutline } from '../annotation'
import { rotation, visibleBounds } from '../core/bounds'
import { projectPresetFrame } from '../core/preset'
import { imageOwners } from '../core/references'
import type { Layer, PresetFrame, Project } from '../model'

function contributes(layer: Layer) {
  return layer.visible && !!layer.opacity
}

function hasHiddenCover(image: Layer) {
  return contributes(image) && image.redactions?.some((r) => r.layerState?.hidden)
}

/** Check the actual output stack, including every linked child of a selected image. */
export function hiddenCoverError(layers: readonly Layer[]) {
  for (const layer of layers) {
    const blocked = layer.preset
      ? contributes(layer) && imageOwners(layer).some(hasHiddenCover)
      : hasHiddenCover(layer)
    if (blocked) return '图片有隐藏的打码层，请先显示打码层或隐藏来源图片再导出'
  }
}

// The image frame includes rotated padding, borders and shadows. Text shadow
// offsets, unlike image decoration offsets, are in board axes after rotation.
function bounds(layer: Layer) {
  const style = layer.annotation
  // The interactive stroke hit box is intentionally at least 12 px tall.
  if (style?.kind === 'line') return visibleBounds({ ...layer, height: style.strokeWidth })
  if (style?.kind === 'arrow') {
    const { cos, sin } = rotation(layer.rotation)
    const points = arrowOutline(layer.width, style.strokeWidth)
    const xs = points.map(([x, y]) => x * cos - y * sin)
    const ys = points.map(([x, y]) => x * sin + y * cos)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
  }
  if (layer.marker) {
    const radius = layer.width / 2
    return { left: -radius, top: -radius, width: layer.width, height: layer.width }
  }
  const frame = visibleBounds(layer)
  const text = layer.text
  if (!text?.shadow) return frame
  const blur = 1.5 * text.shadowBlur // Canvas shadowBlur is twice the standard deviation.
  const left = Math.min(0, text.shadowX - blur)
  const top = Math.min(0, text.shadowY - blur)
  return {
    left: frame.left + left,
    top: frame.top + top,
    width: frame.width + Math.max(0, text.shadowX + blur) - left,
    height: frame.height + Math.max(0, text.shadowY + blur) - top,
  }
}

// A preset's control box spans gaps and can exclude the fixed background.
// Keep each clip separate until it has intersected the board.
function exportFrames(layer: Layer): PresetFrame[] {
  const { preset } = layer
  if (!preset) {
    const frame = bounds(layer)
    const left = layer.x + frame.left
    const top = layer.y + frame.top
    return [{ left, top, right: left + frame.width, bottom: top + frame.height }]
  }
  const frames: PresetFrame[] = []
  const { background, backgroundFrame, windows } = preset
  if (background.kind === 'solid' || (background.kind === 'image' && contributes(background.image)))
    frames.push(projectPresetFrame(preset, backgroundFrame))
  for (const { frame, image } of windows) {
    if (contributes(image)) frames.push(projectPresetFrame(preset, frame))
  }
  return frames
}

/** Return the union of on-board frames, rounded outwards to whole board pixels. */
export function exportSelection(project: Project, selectedIds: readonly string[]) {
  if (!selectedIds.length) return null
  // selectMany has already expanded groups. Editing a single text member must
  // never silently include its unselected siblings in a shared image.
  const ids = new Set(selectedIds)
  const layers: Layer[] = []
  let x = project.width
  let y = project.height
  let right = 0
  let bottom = 0
  for (const layer of project.layers) {
    if (!ids.has(layer.id) || !contributes(layer)) continue
    let onBoard = false
    for (const frame of exportFrames(layer)) {
      const { left, top } = frame
      const r = Math.min(project.width, Math.ceil(frame.right))
      const b = Math.min(project.height, Math.ceil(frame.bottom))
      if (left >= project.width || top >= project.height || r <= 0 || b <= 0) continue
      x = Math.min(x, Math.max(0, Math.floor(left)))
      y = Math.min(y, Math.max(0, Math.floor(top)))
      right = Math.max(right, r)
      bottom = Math.max(bottom, b)
      onBoard = true
    }
    if (onBoard) layers.push(layer)
  }
  return layers.length ? { layers, region: { x, y, width: right - x, height: bottom - y } } : null
}
