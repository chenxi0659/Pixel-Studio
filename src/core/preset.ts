import { canCollage } from '../collageOptions'
import { normalizeDecoration } from '../decoration'
import type {
  Layer,
  PresetDraft,
  PresetFrame,
  PresetHandle,
  PresetSlot,
  PresetWindow,
  UV,
} from '../model'
import { rotatedHalfExtents, rotation } from './bounds'
import { fullFrame, validCrop } from './crop'
import { dragFrame, frameBounds, validateSlots } from './presetFrames'
import { isImageLayer } from './references'
import { MAX_COORDINATE } from './size'

const origin = { x: 0, y: 0 }
const inRange = (n: number) => Number.isFinite(n) && Math.abs(n) <= MAX_COORDINATE

function checkPicture({ x, y, width, height, rotation }: Layer) {
  if (![x, y, width, height, rotation].every(inRange) || width <= 0 || height <= 0)
    throw Error('图片位置、尺寸或角度超出预设范围')
}

/** Centre the existing picture frame over a window or background without stretching it. */
export function fitPresetPicture(layer: Layer, frame: PresetFrame): PresetWindow['image'] {
  if (!isImageLayer(layer) || !layer.id.trim() || (layer.crop && !validCrop(layer.crop)))
    throw Error('预设图片或裁剪范围无效')
  checkPicture(layer)
  const { left, right, top, bottom } = frame
  const half = rotatedHalfExtents(right - left, bottom - top, 0, rotation(layer.rotation))
  const scale = 2 * Math.max(half.x / layer.width, half.y / layer.height)
  if (!Number.isFinite(scale)) throw Error('图片无法等比铺满预设')
  return {
    ...layer,
    // Give Fabric, fullFrame and the window transform the same reduced angle.
    rotation: layer.rotation % 360 || 0,
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: layer.width * scale,
    height: layer.height * scale,
  }
}

/** Validate the dimensions Canvas receives, even for currently hidden backgrounds. */
export function fitPresetBackground(draft: PresetDraft, image: PresetWindow['image']) {
  const fitted = fitPresetPicture(image, draft.backgroundFrame)
  checkPicture(fitted)
  checkPicture(fullFrame(fitted))
  // Backgrounds never detach. Their decoration need not fit a standalone layer.
  checkPicture(sourceFrame(draft, { ...fitted, decoration: undefined }))
  return fitted
}

/** Fit in local space before validating source restoration with the actual parent transform. */
function assembleWindows(layers: readonly Layer[], slots: readonly PresetSlot[]) {
  validateSlots(slots)
  if (
    layers.length !== slots.length ||
    !canCollage(layers) ||
    new Set(layers.map((l) => l.id)).size !== layers.length
  )
    throw Error('每个窗口需要一张不同的可见、未锁定且未成组的图片图层')
  return slots.map(({ id, frame }, i) => ({
    id,
    frame,
    image: fitPresetPicture(layers[i], frame),
  }))
}

/** Inputs are validated project layers in stack order. A slot owns a picture, not an asset. */
export function createPresetDraft(
  layers: readonly Layer[],
  slots: readonly PresetSlot[],
): PresetDraft {
  const windows = assembleWindows(layers, slots)
  return checked({ x: 0, y: 0, scale: 1, windows, backgroundFrame: frameBounds(windows) })
}

export function refitPresetWindows(
  draft: PresetDraft,
  layers: readonly Layer[],
  slots: readonly PresetSlot[],
) {
  const windows = assembleWindows(layers, slots)
  return checked({ ...draft, windows }).windows
}

function findWindow(draft: PresetDraft, id: string) {
  const item = draft.windows.find((w) => w.id === id)
  if (!item) throw Error('未找到预设窗口')
  return item
}

export function projectPresetFrame({ x, y, scale }: PresetDraft, frame: PresetFrame): PresetFrame {
  const left = x + scale * frame.left,
    top = y + scale * frame.top
  const right = x + scale * frame.right,
    bottom = y + scale * frame.bottom
  if (![left, top, right, bottom].every(inRange) || left >= right || top >= bottom)
    throw Error('预设窗口超出可变换范围')
  return { left, top, right, bottom }
}

export function presetBounds(draft: PresetDraft) {
  return projectPresetFrame(draft, frameBounds(draft.windows))
}

/** Validate stored local geometry without re-fitting pictures to their windows. */
export function presetGeometry(draft: PresetDraft) {
  validateSlots(draft.windows)
  const bg = draft.backgroundFrame
  if (
    !bg ||
    ![bg.left, bg.top, bg.right, bg.bottom].every(inRange) ||
    bg.right - bg.left < 1 ||
    bg.bottom - bg.top < 1
  )
    throw Error('预设背景范围无效')
  const { left, top, right, bottom } = presetBounds(checked(draft))
  const width = right - left
  const height = bottom - top
  if (![width, height].every(inRange)) throw Error('预设整体尺寸超出范围')
  return { x: (left + right) / 2, y: (top + bottom) / 2, width, height, rotation: 0 }
}

// Reject a preview that could not later be separated into valid picture layers.
function checked(draft: PresetDraft, items = draft.windows) {
  if (![draft.x, draft.y, draft.scale].every(inRange) || draft.scale <= 0)
    throw Error('预设变换超出范围')
  projectPresetFrame(draft, draft.backgroundFrame)
  for (const { image, frame } of items) {
    projectPresetFrame(draft, frame)
    checkPicture(image)
    const source = sourceFrame(draft, image)
    checkPicture(source)
    // Inverse rotation can put rounding noise from the long axis onto the short axis.
    const extent = Math.max(1, Math.abs(source.x), Math.abs(source.y), source.width, source.height)
    if (Math.min(source.width, source.height) * 1e-6 < 8 * Number.EPSILON * extent)
      throw Error('图片缩放过小，无法准确还原原图坐标')
  }
  return draft
}

function replaceWindow(draft: PresetDraft, original: PresetWindow, next: PresetWindow) {
  const windows = draft.windows.map((w) => (w === original ? next : w))
  return checked({ ...draft, windows }, [next])
}

/** Delta is measured from pointer-down in parent-local pixels. Only moving carries the image. */
export function editPresetWindow(draft: PresetDraft, id: string, handle: PresetHandle, delta: UV) {
  const item = findWindow(draft, id)
  const frame = dragFrame(draft.windows, id, handle, delta)
  const dx = frame.left - item.frame.left,
    dy = frame.top - item.frame.top
  if (!dx && !dy && frame.right === item.frame.right && frame.bottom === item.frame.bottom)
    return draft
  const image =
    handle === 'move' ? { ...item.image, x: item.image.x + dx, y: item.image.y + dy } : item.image
  return replaceWindow(draft, item, { ...item, frame, image })
}

function transform(point: UV, anchor: UV, factor: number, delta: UV) {
  if (![anchor.x, anchor.y, factor, delta.x, delta.y].every(inRange) || factor <= 0)
    throw Error('缩放比例或平移量无效')
  return {
    x: point.x + (point.x - anchor.x) * (factor - 1) + delta.x,
    y: point.y + (point.y - anchor.y) * (factor - 1) + delta.y,
  }
}

/** Parent transform: both the fixed anchor and the subsequent translation use project pixels. */
export function transformPreset(draft: PresetDraft, anchor: UV, factor: number, delta = origin) {
  const point = transform(draft, anchor, factor, delta)
  if (factor === 1 && !delta.x && !delta.y) return draft
  return checked({ ...draft, ...point, scale: draft.scale * factor })
}

/** Picture-only transform: anchor and translation use parent-local pixels. */
export function transformPresetImage(
  draft: PresetDraft,
  id: string,
  anchor: UV,
  factor: number,
  delta = origin,
) {
  const item = findWindow(draft, id)
  const point = transform(item.image, anchor, factor, delta)
  if (factor === 1 && !delta.x && !delta.y) return draft
  const { width, height } = item.image
  const image = { ...item.image, ...point, width: width * factor, height: height * factor }
  return replaceWindow(draft, item, { ...item, image })
}

// Keep frame decoration in parent pixels. If unmasking makes the frame smaller,
// reduce it with the tighter axis so a thick border cannot cover the whole photo.
function detachedDecoration(image: Layer, full: Layer, parentScale: number) {
  const { decoration } = image
  if (!decoration) return
  const scale = Math.min(parentScale, full.width / image.width, full.height / image.height)
  if (scale === 1) return decoration
  const d = normalizeDecoration(decoration)
  const result = { ...decoration }
  const keys = ['radius', 'borderWidth', 'padding', 'shadowX', 'shadowY', 'shadowBlur'] as const
  for (const key of keys) {
    if (!d.shadow && key.startsWith('shadow')) continue
    if (d[key]) result[key] = Math.round(d[key] * scale)
  }
  const normalized = normalizeDecoration(result)
  if (keys.some((key) => result[key] !== undefined && normalized[key] !== Math.round(result[key])))
    throw Error('整体缩放后图片装饰超出可拆分范围')
  // A fractional opening can disappear when Canvas rasterizes the ring. Reserve a
  // full pixel using the same rounded padding as the renderer, or omit the border.
  const originalHalf = Math.min(image.width, image.height) / 2 + d.padding
  if (normalized.borderWidth && d.borderWidth < originalHalf) {
    const outside = Math.min(full.width, full.height) + 2 * normalized.padding
    result.borderWidth = Math.min(
      normalized.borderWidth,
      Math.max(0, Math.floor((outside - 1) / 2)),
    )
  }
  return result
}

/** Bake the mask's pan and zoom into the cropped picture before reconstructing the full source.
 * maskAngle rotates only the clipping path; it must never rotate the underlying pixels. */
function sourceFrame(draft: PresetDraft, image: PresetWindow['image']) {
  const zoom = image.mask ? (image.innerZoom ?? 1) : 1
  const dx = image.mask ? (image.innerX ?? 0) * image.width : 0
  const dy = image.mask ? (image.innerY ?? 0) * image.height : 0
  const { cos, sin } = rotation(image.rotation)
  const full = fullFrame({
    ...image,
    x: draft.x + draft.scale * (image.x + dx * cos - dy * sin),
    y: draft.y + draft.scale * (image.y + dx * sin + dy * cos),
    width: image.width * zoom * draft.scale,
    height: image.height * zoom * draft.scale,
    mask: undefined,
    maskAngle: undefined,
    innerZoom: undefined,
    innerX: undefined,
    innerY: undefined,
  })
  if (image.decoration) full.decoration = detachedDecoration(image, full, draft.scale)
  return full
}

export function detachPresetImage(draft: PresetDraft, id: string): Layer {
  return sourceFrame(draft, findWindow(draft, id).image)
}

function finitePoint(x: number, y: number): UV {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('预设坐标变换无效')
  return { x, y }
}

/** UV is relative to the unflipped source. Neither direction clamps or hit-tests a crop. */
export function presetSourceToProject(draft: PresetDraft, id: string, uv: UV): UV {
  const layer = detachPresetImage(draft, id)
  const { cos, sin } = rotation(layer.rotation)
  const dx = (uv.x - 0.5) * layer.width * (layer.flipX ? -1 : 1)
  const dy = (uv.y - 0.5) * layer.height * (layer.flipY ? -1 : 1)
  return finitePoint(layer.x + dx * cos - dy * sin, layer.y + dx * sin + dy * cos)
}

export function projectToPresetSource(draft: PresetDraft, id: string, point: UV): UV {
  const layer = detachPresetImage(draft, id)
  const { cos, sin } = rotation(layer.rotation)
  const dx = point.x - layer.x,
    dy = point.y - layer.y
  return finitePoint(
    0.5 + ((dx * cos + dy * sin) * (layer.flipX ? -1 : 1)) / layer.width,
    0.5 + ((dy * cos - dx * sin) * (layer.flipY ? -1 : 1)) / layer.height,
  )
}
