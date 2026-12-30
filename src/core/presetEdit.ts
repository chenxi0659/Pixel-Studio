import { normalizeAdjustments, sameAdjustments } from '../adjustments'
import type {
  Layer,
  PresetBackground,
  PresetChange,
  PresetEdit,
  PresetMask,
  PresetParent,
  PresetSlot,
  PresetWindow,
} from '../model'
import { copyLayers, objectIdAllocator } from './copyLayers'
import {
  createPresetDraft,
  detachPresetImage,
  editPresetWindow,
  fitPresetBackground,
  fitPresetPicture,
  presetGeometry,
  refitPresetWindows,
  transformPresetImage,
} from './preset'
import { isImageLayer } from './references'

/** The preview and the eventual transaction replace exactly the same stack entries. */
export function presetLayers(layers: Layer[], { mode, parent, reflow }: PresetEdit): Layer[] {
  if (reflow) return replacePresetStack(layers, parent, reflow.consumedIds, reflow.released)
  if (mode === 'edit') return layers.map((layer) => (layer.id === parent.id ? parent : layer))
  const ids = new Set(parent.preset.windows.map(({ image }) => image.id))
  const result: Layer[] = []
  for (const layer of layers) {
    if (!ids.delete(layer.id)) result.push(layer)
    else if (!ids.size) result.push(parent)
  }
  if (ids.size) throw Error('预设来源已变化，请重新选择图片')
  return result
}

/** Keep the preset at its original depth, immediately above the released photos. */
export function replacePresetStack(
  layers: Layer[],
  parent: PresetParent,
  consumedIds: readonly string[],
  released: Layer[],
) {
  const consumed = new Set(consumedIds)
  const result: Layer[] = []
  for (const layer of layers) {
    if (layer.id === parent.id) result.push(...released, parent)
    else if (!consumed.has(layer.id)) result.push(layer)
  }
  return result
}

export function startPreset(
  layers: Layer[],
  selected: string[],
  slots: readonly PresetSlot[],
): PresetEdit {
  const ids = new Set(selected)
  const sources = layers.filter((layer) => ids.has(layer.id))
  if (sources.length !== selected.length) throw Error('请重新选择图片')
  const preset: PresetMask = {
    ...createPresetDraft(sources, structuredClone(slots)),
    background: { kind: 'transparent' },
  }
  const parent = {
    id: objectIdAllocator(layers)(),
    name: `多图预设 · ${sources.length} 张`,
    opacity: 1,
    visible: true,
    preset,
    ...presetGeometry(preset),
  }
  return { mode: 'create', parent, windowId: preset.windows[0].id, target: 'window' }
}

export function resumePreset(layer: Layer | undefined, windowId?: string): PresetEdit | null {
  if (!layer?.preset || layer.locked || !layer.visible) return null
  const { preset } = layer
  const item =
    windowId === undefined
      ? preset.windows.find(({ image }) => image.visible && !image.locked)
      : preset.windows.find((candidate) => candidate.id === windowId)
  // A hidden or locked child remains part of the saved preset, but it is not an
  // editable target. When opening from the parent row choose the first usable
  // child so the editor never starts with a dead selection.
  if (!item || !item.image.visible || item.image.locked) return null
  return {
    mode: 'edit',
    parent: { ...layer, preset },
    windowId: item.id,
    target: windowId === undefined ? 'window' : 'image',
  }
}

export function backgroundLock(background: PresetBackground) {
  if (background.kind !== 'image') return
  if (background.image.locked) return 'image'
  if (background.image.redactions?.some((r) => r.layerState?.locked)) return 'redactions'
}

export function removalError(layer: Layer) {
  if (layer.locked) return '请先解锁图层'
  if (layer.preset && backgroundLock(layer.preset.background))
    return '请先解锁背景图片及其打码层，再解除预设'
  if (layer.redactions?.some((r) => r.layerState?.locked)) return '请先解锁关联的打码层'
}

/** A released picture keeps its owner ID and cover state. Only the background is discarded. */
export function releasePicture(parent: Layer, mask: PresetMask, id: string): Layer {
  const image = detachPresetImage(mask, id)
  return {
    ...image,
    visible: parent.visible && image.visible,
    opacity: parent.opacity * image.opacity,
  }
}

export function unlockBackground(
  background: PresetBackground,
  target: 'image' | 'redactions',
): PresetBackground {
  if (background.kind !== 'image' || backgroundLock(background) !== target) return background
  const image =
    target === 'image'
      ? { ...background.image, locked: undefined }
      : clearCoverFlag(background.image, 'locked')
  return { kind: 'image', image }
}

/** Showing a cover and unlocking it are separate edits. Preserve the other flag. */
function clearCoverFlag(image: PresetWindow['image'], flag: 'hidden' | 'locked') {
  if (!image.redactions?.some((r) => r.layerState?.[flag])) return image
  const redactions = image.redactions.map((r) => {
    if (!r.layerState?.[flag]) return r
    const next = { ...r }
    const state = { ...r.layerState }
    delete state[flag]
    if (state.hidden || state.locked) next.layerState = state
    else delete next.layerState
    return next
  })
  return { ...image, redactions }
}

function backgroundFor(
  layers: Layer[],
  parent: PresetParent,
  change: Extract<PresetChange, { kind: 'background' | 'unlockBackground' }>,
): PresetBackground {
  const { preset } = parent
  const current = preset.background
  if (change.kind === 'unlockBackground') return unlockBackground(current, change.target)
  if (backgroundLock(current)) throw Error('请先解锁背景图片及其打码层，再更换背景')
  if (change.value === 'transparent')
    return current.kind === 'transparent' ? current : { kind: 'transparent' }
  if (change.value === 'solid') {
    const color = change.color
    if (!color || !/^#[0-9a-f]{6}$/i.test(color)) throw Error('请选择有效的背景颜色')
    return current.kind === 'solid' && current.color === color ? current : { kind: 'solid', color }
  }
  const source =
    preset.windows.find((w) => w.image.id === change.sourceId)?.image ??
    layers.find((l) => l.id === change.sourceId)
  if (!isImageLayer(source) || !source.visible || source.locked) throw Error('请选择可用的背景图片')
  // Own a separate copy, including its redactions, while sharing the decoded asset.
  const [copy] = copyLayers([source], [...layers, parent], 'paste')
  const image = {
    ...copy,
    assetId: source.assetId,
    groupId: undefined,
    rotation: source.rotation % 360,
  }
  fitPresetBackground(preset, image)
  return { kind: 'image', image }
}

/** Only clear the hidden flag. IDs, lock state, geometry and shared assets stay intact. */
export function showPresetRedactions(preset: PresetMask, windowId?: string): PresetMask {
  const windows = preset.windows.map((item) => {
    if (windowId !== undefined && item.id !== windowId) return item
    const image = clearCoverFlag(item.image, 'hidden')
    return image === item.image ? item : { ...item, image }
  })
  let { background } = preset
  if (windowId === undefined && background.kind === 'image') {
    const image = clearCoverFlag(background.image, 'hidden')
    if (image !== background.image) background = { ...background, image }
  }
  if (background === preset.background && windows.every((w, i) => w === preset.windows[i]))
    return preset
  return { ...preset, windows, background }
}

function samePictureFrame(a: Layer, b: Layer) {
  // Re-fitting a rotated picture may round its dimensions by a few ulps.
  const same = (x: number, y: number) => Math.abs(x - y) <= 4 * Number.EPSILON * Math.max(x, y)
  return a.x === b.x && a.y === b.y && same(a.width, b.width) && same(a.height, b.height)
}

function pictureFor(
  item: PresetWindow,
  change: Extract<PresetChange, { kind: 'picture' | 'fit' }>,
) {
  const { image } = item
  if (change.kind === 'fit') {
    const fit = fitPresetPicture(image, item.frame)
    return samePictureFrame(fit, image) ? image : fit
  }
  const { opacity = image.opacity, flipX = image.flipX, flipY = image.flipY } = change
  if (
    !Number.isFinite(opacity) ||
    opacity < 0 ||
    opacity > 1 ||
    [flipX, flipY].some((flag) => flag !== undefined && typeof flag !== 'boolean') ||
    Object.entries(change.adjustments ?? {}).some(([key, value]) =>
      key === 'monochrome' ? typeof value !== 'boolean' : !Number.isFinite(value),
    )
  )
    throw Error('图片属性无效')
  const values = normalizeAdjustments({ ...image.adjustments, ...change.adjustments })
  const same = sameAdjustments(image.adjustments, values)
  if (same && image.opacity === opacity && !!image.flipX === !!flipX && !!image.flipY === !!flipY)
    return image
  const adjustments = same ? image.adjustments : sameAdjustments(values) ? undefined : values
  return { ...image, opacity, flipX, flipY, adjustments }
}

/** Layout candidates use rounded dimensions; map their edges back to the fixed local frame. */
export function layoutWindows(preset: PresetMask, images: Layer[], slots: readonly PresetSlot[]) {
  const { left, top, right, bottom } = preset.backgroundFrame
  const x = (right - left) / Math.round(right - left)
  const y = (bottom - top) / Math.round(bottom - top)
  const local = slots.map(({ id, frame }) => ({
    id,
    frame: {
      left: left + frame.left * x,
      right: left + frame.right * x,
      top: top + frame.top * y,
      bottom: top + frame.bottom * y,
    },
  }))
  return refitPresetWindows(preset, images, local)
}

function changeMask(layers: Layer[], edit: PresetEdit, change: PresetChange): PresetMask {
  const { parent, windowId } = edit
  const { preset } = parent
  if (change.kind === 'background' || change.kind === 'unlockBackground') {
    const background = backgroundFor(layers, parent, change)
    return background === preset.background ? preset : { ...preset, background }
  }
  if (change.kind === 'layout') {
    const windows = layoutWindows(
      preset,
      preset.windows.map((w) => w.image),
      change.slots,
    )
    // Layouts always keep the same images in order. Ignore generated slot IDs.
    const unchanged = windows.every(({ frame, image }, i) => {
      const old = preset.windows[i]
      return (
        frame.left === old.frame.left &&
        frame.top === old.frame.top &&
        frame.right === old.frame.right &&
        frame.bottom === old.frame.bottom &&
        samePictureFrame(image, old.image)
      )
    })
    if (unchanged) return preset
    return { ...preset, windows }
  }
  const item = preset.windows.find((w) => w.id === windowId)
  if (!item || item.image.locked || !item.image.visible) throw Error('无法编辑隐藏或锁定的图片')
  if (change.kind === 'window' || change.kind === 'image') {
    const draft =
      change.kind === 'window'
        ? editPresetWindow(preset, windowId, change.handle, change.delta)
        : transformPresetImage(preset, windowId, change.anchor, change.factor, change.delta)
    return draft === preset ? preset : { ...draft, background: preset.background }
  }
  const image = pictureFor(item, change)
  if (image === item.image) return preset
  return { ...preset, windows: preset.windows.map((w) => (w === item ? { ...w, image } : w)) }
}

export function changePreset(layers: Layer[], edit: PresetEdit, change: PresetChange): PresetEdit {
  const preset = changeMask(layers, edit, change)
  if (preset === edit.parent.preset) return edit
  const index = edit.parent.preset.windows.findIndex((w) => w.id === edit.windowId)
  const parent = { ...edit.parent, preset, ...presetGeometry(preset) }
  return { ...edit, parent, windowId: preset.windows[index].id }
}
