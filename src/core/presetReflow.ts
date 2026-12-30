import type {
  Layer,
  PresetCountChange,
  PresetEdit,
  PresetParent,
  PresetPictureChange,
  PresetSlot,
  PresetWindow,
} from '../model'
import { copyLayers } from './copyLayers'
import { fitPresetPicture, presetGeometry } from './preset'
import { layoutWindows, releasePicture, replacePresetStack } from './presetEdit'
import { isImageLayer } from './references'

export function availablePresetSource(layer: Layer) {
  return isImageLayer(layer) && layer.visible && !layer.locked && !layer.groupId
}

function sources(layers: Layer[], ids: readonly string[]) {
  const selected = new Set(ids)
  const result = layers.filter((layer) => selected.has(layer.id))
  if (result.length !== ids.length || !result.every(availablePresetSource))
    throw Error('请选择不同的可见、未锁定且未成组的普通图片')
  return result
}

function checkEdit(layers: Layer[], { mode, parent }: PresetEdit) {
  if (
    mode !== 'edit' ||
    !parent.visible ||
    parent.locked ||
    layers.find((l) => l.id === parent.id)?.preset !== parent.preset
  )
    throw Error('请先进入预设编辑')
}

function withWindows(parent: PresetParent, windows: readonly PresetWindow[]) {
  const preset = { ...parent.preset, windows }
  return { ...parent, preset, ...presetGeometry(preset) }
}

/** The original edit remains available for Esc. No detached layer is published until Apply. */
export function previewReflow(
  layers: Layer[],
  edit: PresetEdit,
  change: PresetCountChange,
  slots: readonly PresetSlot[],
): PresetEdit {
  checkEdit(layers, edit)
  const { parent } = edit
  const { preset } = parent
  const { removeWindowIds, addLayerIds } = change
  if (!!removeWindowIds.length === !!addLayerIds.length) throw Error('请单独增加或减少图片数量')
  if (preset.windows.some(({ image }) => !image.visible || image.locked))
    throw Error('预设包含隐藏或锁定的图片，无法重排')
  const removed = new Set(removeWindowIds)
  const outgoing = preset.windows.filter((w) => removed.has(w.id))
  if (outgoing.length !== removeWindowIds.length) throw Error('请选择有效且不重复的移出图片')
  const incoming = sources(layers, addLayerIds)
  const images = preset.windows.filter((w) => !removed.has(w.id)).map((w) => w.image)
  const windows = layoutWindows(preset, [...images, ...incoming], slots)
  const next = withWindows(parent, windows)
  // Preserve custom names, including the suffix of a copied parent.
  const autoName = `多图预设 · ${preset.windows.length} 张`
  const suffix = parent.name.slice(autoName.length)
  if (parent.name.startsWith(autoName) && /^( 副本)*$/.test(suffix))
    next.name = `多图预设 · ${windows.length} 张${suffix}`
  const active = preset.windows.find((w) => w.id === edit.windowId)?.image.id
  return {
    mode: 'create',
    parent: next,
    windowId: windows.find((w) => w.image.id === active)?.id ?? windows[0].id,
    target: 'window',
    reflow: {
      previous: edit,
      consumedIds: incoming.map((l) => l.id),
      released: outgoing.map((w) => releasePicture(parent, preset, w.id)),
    },
  }
}

/** Swap owns both originals. Replacement and reuse return the outgoing photo to the stack. */
export function changePicture(layers: Layer[], edit: PresetEdit, change: PresetPictureChange) {
  checkEdit(layers, edit)
  const { parent } = edit
  const { preset } = parent
  const item = preset.windows.find((w) => w.id === edit.windowId)
  if (!item || item.image.locked || !item.image.visible) throw Error('当前图片不可编辑')
  const consumed: string[] = []
  let other: PresetWindow | undefined
  let replacement: Layer
  if (change.kind === 'replace') {
    consumed.push(change.sourceLayerId)
    replacement = sources(layers, consumed)[0]
  } else {
    other = preset.windows.find((w) => w.id === change.sourceWindowId)
    if (!other || other === item || !other.image.visible || other.image.locked)
      throw Error('请选择另一个可编辑窗口')
    replacement =
      change.kind === 'reuse' ? copyLayers([other.image], layers, 'paste')[0] : other.image
  }
  const windows = preset.windows.map((w) => {
    if (w === item) return { ...w, image: fitPresetPicture(replacement, w.frame) }
    if (change.kind === 'swap' && w === other)
      return { ...w, image: fitPresetPicture(item.image, w.frame) }
    return w
  })
  const next = withWindows(parent, windows)
  const released = change.kind === 'swap' ? [] : [releasePicture(parent, preset, item.id)]
  return {
    edit: { ...edit, parent: next },
    layers: replacePresetStack(layers, next, consumed, released),
  }
}
