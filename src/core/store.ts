import { neutral, normalizeAdjustments, sameAdjustments } from '../adjustments'
import { defaultDecoration, normalizeDecoration, sameDecoration } from '../decoration'
import { privacyCommands, reconcilePrivacy } from './privacy'
import { emptyPicker, pickerCommands } from './picker'
import { create } from 'zustand'
import { defaultAnnotation, lineHeight, normalizeAnnotation } from '../annotation'
import { isInk } from '../ink'
import {
  defaultMarker,
  makeMarker,
  markerDiameter,
  nextMarkerNumber,
  validMarkerColor,
  validMarkerNumber,
} from '../marker'
import { cropFrame, fitRatio, fullFrame, validCrop, whole } from './crop'
import { layout } from './layout'
import { changePresetParent } from './presetParent'
import { idlePreset, presetCommands } from './presetCommands'
import {
  releasePicture,
  removalError,
  resumePreset,
  showPresetRedactions,
  unlockBackground,
} from './presetEdit'
import {
  collectAssetIds,
  isImageLayer,
  redactionKey,
  resolveRedaction,
  selectionUnitKey,
} from './references'
import { changeRedaction, insertRedaction } from './redactionEdits'
import { copyLayers, objectIdAllocator } from './copyLayers'
import { collageLayout } from './collage'
import { artLayout } from './artLayout'
import { stylePhotos } from './artRecipe'
import { createTextLayer, normalizeText, textLayout } from '../text'
import { canEditGroupMember, expandGroupSelection, selectionAfterRemoval } from './selection'
import { checkProjectEdit, checkTextContent } from '../project'
import { CURRENT_DOCUMENT_VERSION, PRESET_DOCUMENT_VERSION } from '../project/schema'
import { checkSize } from './size'
import type {
  Adjustments,
  Annotation,
  ArtLayoutOptions,
  ArtRecipe,
  Change,
  Editor,
  ImageDecoration,
  Layer,
  PresetEdit,
  Project,
  RedactionLayer,
  TextData,
  Tool,
  View,
} from '../model'

const drawing = (tool: Tool) => tool === 'annotate' || tool === 'marker'

export function blankProject(width = 1920, height = 1080): Project {
  checkSize(width, height)
  return { version: CURRENT_DOCUMENT_VERSION, width, height, layers: [] }
}
type Snapshot = Pick<Editor, 'project' | 'selectedIds'>
const before: Snapshot[] = [],
  after: Snapshot[] = []
const firstProject = blankProject()
let initial: Project | null = firstProject
let size = { width: 0, height: 0 }
/** Live typing or slider input is coalesced into one history entry until blur, undo or a style change. */
type SessionKind = 'text' | 'adjustments' | 'decoration'
let editSession: { kind: SessionKind; id: string; before: Snapshot } | null = null
let textFocusSeq = 0
// A rejected command must not publish a document, selection or history update.
const errorListeners = new Set<(message: string) => void>()
export function onEditError(listener: (message: string) => void) {
  errorListeners.add(listener)
  return () => {
    errorListeners.delete(listener)
  }
}
function rejectEdit(action: string, error: unknown): false {
  const detail = error instanceof Error ? error.message : String(error)
  for (const notify of errorListeners) notify(`无法${action}：${detail}`)
  return false
}
const snapshot = ({ project, selectedIds }: Editor) => ({ project, selectedIds })
function fitZoom(project: Project) {
  const { width: w, height: h } = size
  if (!w || !h) return 0.02
  return Math.min(
    Math.max(w - 112, w * 0.7) / project.width,
    Math.max(h - 112, h * 0.7) / project.height,
    1,
  )
}

export function minimumZoom(project: Project) {
  return Math.min(0.02, fitZoom(project))
}

function viewport(project: Project, view: View, value: number | 'fit'): View {
  const { width: w, height: h } = size
  if (value === 'fit') {
    const zoom = fitZoom(project)
    return { zoom, x: (w - project.width * zoom) / 2, y: (h - project.height * zoom) / 2 }
  }
  const zoom = Math.min(16, Math.max(minimumZoom(project), value))
  return {
    zoom,
    x: w / 2 - ((w / 2 - view.x) * zoom) / view.zoom,
    y: h / 2 - ((h / 2 - view.y) * zoom) / view.zoom,
  }
}

export function setViewportSize(width: number, height: number) {
  if (width <= 0 || height <= 0) return
  const old = size
  size = { width, height }
  const { view, zoomTo, setView } = useEditor.getState()
  if (!old.width) zoomTo('fit')
  else
    setView({ ...view, x: view.x + (width - old.width) / 2, y: view.y + (height - old.height) / 2 })
}
export { checkSize }
export function draftProject() {
  const project =
    editSession && editSession.kind !== 'text'
      ? editSession.before.project
      : useEditor.getState().project
  return project === initial ? null : project
}
export function retainedIds() {
  const ids = new Set<string>()
  for (const { project } of [...before, ...after, useEditor.getState()])
    collectAssetIds(project.layers, ids)
  return ids
}

/** Committing a live preview can prune history without replacing its project. */
export function onAssetReferencesChanged(listener: () => void) {
  let oldest = before[0]
  return useEditor.subscribe((state, previous) => {
    const historyChanged = oldest !== before[0] || (previous.canRedo && !state.canRedo)
    oldest = before[0]
    // Typing and slider previews cannot change the set of referenced images.
    if (historyChanged || (!editSession && state.project !== previous.project)) listener()
  })
}

function replaceLayer(project: Project, next: Layer): Project {
  return { ...project, layers: project.layers.map((l) => (l.id === next.id ? next : l)) }
}
export const useEditor = create<Editor>((set, get) => {
  // Re-entering a brush via the rail passes through the shape tool first.
  const brushStyles = new Map<'pen' | 'highlighter', Annotation>()
  const selection = (selectedIds: string[]) => ({
    selectedIds,
    selectedId: selectedIds.at(-1) ?? null,
  })
  const idle = { cropDraft: null, cropRatio: null }
  function restore(
    { project, selectedIds }: Snapshot,
    keepDrawing = false,
    presetEdit: PresetEdit | null = null,
  ) {
    const { tool } = get()
    set({
      ...(tool === 'picker' ? emptyPicker : {}),
      tool:
        tool === 'picker' || tool === 'text' || (drawing(tool) && !keepDrawing) ? 'select' : tool,
      textFocus: null,
      project,
      ...selection(keepDrawing ? [] : selectedIds),
      privacy:
        selectedIds.length === 1 && get().selectedId === selectedIds[0]
          ? reconcilePrivacy(
              get().privacy,
              project.layers.find((l) => l.id === selectedIds[0]),
            )
          : null,
      ...idle,
      presetEdit,
      presetGesture: null,
      dirty: project !== initial,
      canUndo: before.length > 0,
      canRedo: after.length > 0,
    })
  }
  function settleEdit(cancel = false) {
    const session = editSession
    if (!session) return
    editSession = null
    const now = snapshot(get())
    if (now.project === session.before.project) return
    if (session.kind !== 'text') {
      const original = session.before.project.layers.find((l) => l.id === session.id)
      const current = now.project.layers.find((l) => l.id === session.id)
      const unchanged =
        session.kind === 'adjustments'
          ? sameAdjustments(original?.adjustments, current?.adjustments)
          : sameDecoration(original?.decoration, current?.decoration)
      if (cancel || unchanged) {
        restore(session.before)
        return
      }
    }
    before.push(session.before)
    if (before.length > 80) before.shift()
    after.length = 0
    restore(now)
  }
  function canPublish(project: Project, action: string) {
    try {
      checkProjectEdit(get().project, project)
      return true
    } catch (error) {
      return rejectEdit(action, error)
    }
  }
  function commit(
    project: Project,
    {
      selectedIds = get().selectedIds,
      keepDrawing = false,
      action = '修改项目',
      finishCrop = false,
      prepareCut,
      preset,
    }: {
      selectedIds?: string[]
      keepDrawing?: boolean
      action?: string
      finishCrop?: boolean
      prepareCut?: () => boolean
      preset?: PresetEdit
    } = {},
  ) {
    if ((get().cropDraft && !finishCrop) || (get().presetEdit && !preset)) return false
    // Refusal must also leave the active typing or slider session intact.
    if (!canPublish(project, action)) return false
    if (prepareCut && !prepareCut()) return false
    settleEdit()
    before.push(snapshot(get()))
    if (before.length > 80) before.shift()
    after.length = 0
    restore({ project, selectedIds }, keepDrawing, preset?.mode === 'edit' ? preset : null)
    return true
  }
  function append(items: Layer[], mode: 'last' | 'paste' | 'duplicate' | 'draw' = 'last') {
    const { project, cropDraft } = get()
    if (!items.length || cropDraft) return false
    // Joining an existing group is an explicit group command, never an addition side effect.
    if (items.some((layer) => layer.groupId)) {
      const incoming = new Set(items.map((layer) => layer.groupId))
      if (project.layers.some((layer) => layer.groupId && incoming.has(layer.groupId)))
        return rejectEdit('新增图层', '组合标识与已有组合重复')
    }
    const last = selectionUnitKey(items[items.length - 1])
    const targets = mode === 'last' ? items.filter((l) => selectionUnitKey(l) === last) : items
    // A cross-document paste must validate the V3 candidate and its assets as one undo step.
    const version = items.some((item) => item.preset) ? PRESET_DOCUMENT_VERSION : project.version
    return commit(
      { ...project, version, layers: [...project.layers, ...items] },
      {
        selectedIds: targets.map((l) => l.id),
        keepDrawing: mode === 'draw',
        action: mode === 'paste' ? '粘贴图层' : mode === 'duplicate' ? '复制图层' : '新增图层',
      },
    )
  }
  function preview(kind: SessionKind, layer: Layer) {
    if (get().presetEdit) return false
    const project = replaceLayer(get().project, layer)
    if (!canPublish(project, '修改图层')) return false
    if (editSession?.kind !== kind || editSession.id !== layer.id) {
      settleEdit()
      editSession = { kind, id: layer.id, before: snapshot(get()) }
    }
    set({ project, dirty: true })
    return true
  }
  function editText(id: string, value: TextData, live: boolean) {
    const { project, cropDraft } = get()
    const layer = project.layers.find((l) => l.id === id)
    if (cropDraft || !layer?.text || layer.locked) return false
    const text = normalizeText(value)
    try {
      checkTextContent(text.content)
    } catch (error) {
      return rejectEdit('修改文字', error)
    }
    if ((Object.keys(text) as (keyof TextData)[]).every((key) => layer.text?.[key] === text[key]))
      return false
    const { width, height } = textLayout(text)
    const next = { ...layer, text, width, height }
    return live ? preview('text', next) : commit(replaceLayer(project, next))
  }
  function step(source: Snapshot[], dest: Snapshot[]) {
    const { presetEdit, presetGesture } = get()
    if (presetGesture || presetEdit?.mode === 'create') return
    if (get().cropDraft) {
      set(idle)
      return
    }
    settleEdit()
    const next = source.pop()
    if (!next) return
    const { width, height } = get().project
    dest.push(snapshot(get()))
    let resumed: PresetEdit | null = null
    if (
      presetEdit &&
      next.selectedIds.length === 1 &&
      next.selectedIds[0] === presetEdit.parent.id
    ) {
      const layer = next.project.layers.find((l) => l.id === presetEdit.parent.id)
      // A new layout can replace or reassign every window ID, including a copy's UUIDs.
      const active = presetEdit.parent.preset.windows.find((w) => w.id === presetEdit.windowId)
      const slot = layer?.preset?.windows.find((w) => w.image.id === active?.image.id)
      const edit = resumePreset(layer, slot?.id ?? presetEdit.windowId) ?? resumePreset(layer)
      if (edit) resumed = { ...edit, target: presetEdit.target }
    }
    restore(
      next,
      get().tool === 'marker' || (get().tool === 'annotate' && isInk(get().annotationStyle.kind)),
      resumed,
    )
    if (next.project.width !== width || next.project.height !== height) get().zoomTo('fit')
  }
  function expand(ids: string[]) {
    return expandGroupSelection(get().project.layers, ids)
  }
  function selected(id?: string) {
    const { project, selectedIds } = get()
    // Expand even when the id is already selected: inline-editing a member of a
    // group temporarily narrows selectedIds to that member without dissolving it.
    const ids = new Set(expand(id && !selectedIds.includes(id) ? [id] : selectedIds))
    return project.layers.filter((l) => ids.has(l.id))
  }
  function change(updates: Record<string, Change>) {
    const { project } = get()
    // V1 accepts IDs such as __proto__ and constructor. Ignore inherited keys.
    const updateFor = (id: string) => (Object.hasOwn(updates, id) ? updates[id] : undefined)
    // A partial lock or hide would let Fabric transform just part of a group.
    const flags = new Map<string, Change>()
    for (const { id, groupId } of project.layers) {
      const change = updateFor(id)
      if (!groupId || !change) continue
      const pair = flags.get(groupId) ?? {}
      if (change.visible !== undefined) pair.visible = change.visible
      if (change.locked !== undefined) pair.locked = change.locked
      if (Object.keys(pair).length) flags.set(groupId, pair)
    }
    let changed = false
    let rejection: string | undefined
    const batch = Object.keys(updates).length > 1
    const layers = project.layers.map((old) => {
      const common = old.groupId && flags.get(old.groupId)
      const update = updateFor(old.id)
      const patch = common ? { ...update, ...common } : update
      if (!patch) return old
      // A spread of a partial Layer can contain extra keys even with the narrowed Change type.
      if (Object.hasOwn(patch, 'id') || Object.hasOwn(patch, 'assetId')) {
        rejection = '不能修改图层标识或替换来源素材'
        return old
      }
      if (Object.hasOwn(patch, 'redactions')) {
        rejection = '请单独编辑打码层'
        return old
      }
      if (Object.hasOwn(patch, 'preset')) {
        rejection = '请通过预设编辑调整窗口和图片'
        return old
      }
      const keys = Object.keys(patch) as (keyof Change)[]
      if (old.locked && keys.some((k) => !['name', 'visible', 'locked'].includes(k))) {
        rejection = '请先解锁图层'
        return old
      }
      if (old.preset) {
        try {
          const next = changePresetParent(old, patch, batch)
          if (next !== old) changed = true
          return next
        } catch (error) {
          rejection = error instanceof Error ? error.message : '预设变换无效'
          return old
        }
      }
      if (
        !keys.some((k) => (k === 'locked' ? !!old.locked !== !!patch.locked : old[k] !== patch[k]))
      )
        return old
      const next = { ...old, ...patch }
      // `false` takes one more byte than `true`. Omit the optional flag so unlocking
      // remains possible even when locking the group filled the manifest exactly.
      if (patch.locked === false) next.locked = undefined
      if (old.marker) {
        const marker = next.marker
        if (!marker || !validMarkerNumber(marker.number) || !validMarkerColor(marker.color)) {
          rejection = '序号或颜色无效'
          return old
        }
        if (marker.number !== old.marker.number && patch.name === undefined) {
          const autoName = '序号 ' + old.marker.number
          const suffix = old.name.slice(autoName.length)
          if (old.name.startsWith(autoName) && /^( 副本)*$/.test(suffix))
            next.name = '序号 ' + marker.number + suffix
        }
        if (patch.width !== undefined || patch.height !== undefined)
          next.width = next.height = markerDiameter(patch.width ?? patch.height ?? old.width)
        if (
          keys.every((k) =>
            k === 'marker'
              ? old.marker?.number === marker.number && old.marker.color === marker.color
              : next[k] === old[k],
          )
        )
          return old
      }
      if (next.annotation) {
        // Retain extensions from the target project when normalizing editable fields.
        if (patch.annotation)
          next.annotation = { ...old.annotation, ...normalizeAnnotation(next.annotation) }
        // A style-only edit (e.g. opacity) must also preserve legacy hit boxes.
        const reshape =
          patch.width !== undefined ||
          patch.height !== undefined ||
          old.annotation?.strokeWidth !== next.annotation.strokeWidth ||
          old.annotation?.kind !== next.annotation.kind
        if (reshape && old.ink && old.annotation) {
          // Changing nib diameter must not move the centreline or its end points.
          const previous = old.annotation.strokeWidth
          const diameter = next.annotation.strokeWidth
          const axis = (size: number, requested?: number) =>
            // Legacy frames can be thinner than the nib. drawInkLayer treats that span as zero.
            size <= previous
              ? diameter
              : requested === undefined
                ? size - previous + diameter
                : Math.max(diameter + 0.01, requested)
          next.width = axis(old.width, patch.width)
          next.height = axis(old.height, patch.height)
        }
        if (reshape && (next.annotation.kind === 'line' || next.annotation.kind === 'arrow'))
          next.height = lineHeight(next.annotation, next.width)
      }
      if (
        ![
          next.x,
          next.y,
          next.rotation,
          next.width,
          next.height,
          next.opacity,
          next.maskAngle ?? 0,
          next.innerX ?? 0,
          next.innerY ?? 0,
          next.innerZoom ?? 1,
        ].every(Number.isFinite) ||
        next.width <= 0 ||
        next.height <= 0 ||
        next.opacity < 0 ||
        next.opacity > 1 ||
        (next.innerZoom ?? 1) <= 0 ||
        (next.crop && !validCrop(next.crop))
      ) {
        rejection = '位置、尺寸、透明度或裁剪参数无效'
        return old
      }
      changed = true
      return next
    })
    if (rejection) return rejectEdit('修改图层', rejection)
    return changed && commit({ ...project, layers })
  }
  function regroup(group: boolean) {
    const items = selected()
    if (items.some((l) => l.locked)) return
    if (items.some((l) => l.preset))
      return rejectEdit(group ? '组合' : '解组', '请先移除选择中的多图预设')
    let groupId: string | undefined
    if (group) {
      if (items.length < 2 || new Set(items.map(selectionUnitKey)).size < 2) return
      if (items.some((l) => l.visible !== items[0].visible)) return
      try {
        groupId = objectIdAllocator(get().project.layers)()
      } catch (error) {
        return rejectEdit('组合图层', error)
      }
    } else if (!items.some((l) => l.groupId)) return
    change(Object.fromEntries(items.map((l) => [l.id, { groupId }])))
  }
  function current(): Layer | undefined {
    const s = get()
    return !s.presetEdit && s.selectedIds.length === 1
      ? s.project.layers.find(
          (l) => l.id === s.selectedId && !l.locked && l.visible && isImageLayer(l),
        )
      : undefined
  }
  function editAdjustments(id: string, changes: Partial<Adjustments>, finish = false) {
    const state = get()
    if (state.cropDraft || state.privacy || state.tool === 'picker') return
    const layer = current()
    if (
      !layer ||
      layer.id !== id ||
      Object.entries(changes).some(([key, value]) =>
        key === 'monochrome' ? typeof value !== 'boolean' : !Number.isFinite(value),
      )
    )
      return
    const values = normalizeAdjustments({ ...layer.adjustments, ...changes })
    if (!sameAdjustments(layer.adjustments, values)) {
      const adjustments = sameAdjustments(values) ? undefined : values
      if (!preview('adjustments', { ...layer, adjustments })) return
    }
    if (finish) state.finishAdjustments()
  }
  function editDecoration(id: string, changes: Partial<ImageDecoration>, finish = false) {
    const state = get()
    if (state.cropDraft || state.privacy || state.tool === 'picker') return
    const layer = current()
    if (!layer || layer.id !== id) return
    const values = normalizeDecoration({ ...layer.decoration, ...changes })
    if (!sameDecoration(layer.decoration, values)) {
      const decoration = sameDecoration(values) ? undefined : values
      if (!preview('decoration', { ...layer, decoration })) return
    }
    if (finish) state.finishDecoration()
  }
  function arrange(options: ArtLayoutOptions, recipe?: ArtRecipe) {
    const { project, selectedIds, cropDraft, privacy, presetEdit, tool } = get()
    const action = recipe ? '应用艺术风格' : '重新排列图片'
    if (cropDraft || privacy || presetEdit || (tool !== 'select' && tool !== 'hand'))
      return rejectEdit(action, '请先完成当前编辑')
    const ids = new Set(selectedIds)
    const photos = project.layers.filter((layer) => ids.has(layer.id))
    if (photos.length !== selectedIds.length) return rejectEdit(action, '请重新选择图片')
    let arranged: Layer[]
    try {
      const input = recipe ? stylePhotos(photos, project, recipe) : photos
      arranged = artLayout(input, project, options)
    } catch (error) {
      return rejectEdit(action, error)
    }
    const unchanged = arranged.every((next, i) => {
      const old = photos[i]
      return (
        old.id === next.id &&
        old.rotation === next.rotation &&
        Math.abs(old.x - next.x) < 1e-8 &&
        Math.abs(old.y - next.y) < 1e-8 &&
        Math.abs(old.width - next.width) < 1e-8 &&
        Math.abs(old.height - next.height) < 1e-8 &&
        sameDecoration(old.decoration, next.decoration)
      )
    })
    if (unchanged) return false
    // Fill only selected slots. In particular, don't move intervening text or groups.
    let index = 0
    const layers = project.layers.map((layer) => (ids.has(layer.id) ? arranged[index++] : layer))
    return commit({ ...project, layers }, { action })
  }
  function move(items: Layer[], targetId: string, above: boolean) {
    const { project } = get()
    if (!items.length || items.some((l) => l.id === targetId || l.locked)) return
    const moving = new Set(items)
    const layers = project.layers.filter((l) => !moving.has(l))
    const i = layers.findIndex((l) => l.id === targetId)
    if (i < 0) return
    layers.splice(i + Number(above), 0, ...items)
    if (layers.some((l, i) => l !== project.layers[i])) commit({ ...project, layers })
  }
  function moveChild(child: RedactionLayer, to: number) {
    const { source, index, locked } = child
    const items = source.redactions!
    if (source.locked || locked || index === to || to < 0 || to >= items.length) return
    const redactions = items.slice()
    redactions.splice(index, 1)
    redactions.splice(to, 0, child.value)
    commit(replaceLayer(get().project, { ...source, redactions }), { action: '调整打码层顺序' })
  }
  function removeChild(child: RedactionLayer, prepareCut?: () => boolean) {
    const { source, index, locked } = child
    if (source.locked || locked || (prepareCut && !source.visible)) return false
    const { project, selectedIds } = get()
    const redactions = source.redactions!.filter((_, i) => i !== index)
    const next = replaceLayer(project, { ...source, redactions })
    const prepare =
      prepareCut &&
      (() => {
        try {
          const copy = insertRedaction(project.layers, { ...source, redactions }, child.value)
          checkProjectEdit(next, replaceLayer(next, copy.layer))
        } catch (error) {
          return rejectEdit('剪切打码层', error)
        }
        return prepareCut()
      })
    return commit(next, {
      selectedIds: selectedIds.includes(child.id) ? expand([source.id]) : selectedIds,
      action: prepareCut ? '剪切打码层' : '删除打码层',
      prepareCut: prepare,
    })
  }
  function replaceDocument(project: Project, source: 'file' | 'draft' = 'file') {
    before.length = after.length = 0
    brushStyles.clear()
    editSession = null
    initial = source === 'file' ? project : null
    set({
      project,
      documentEpoch: get().documentEpoch + 1,
      ...emptyPicker,
      annotationStyle: defaultAnnotation,
      markerStyle: defaultMarker,
      textFocus: null,
      privacy: null,
      ...selection([]),
      ...idle,
      ...idlePreset,
      canUndo: false,
      canRedo: false,
      dirty: source === 'draft',
      tool: 'select',
      view: viewport(project, get().view, 'fit'),
    })
  }
  return {
    project: firstProject,
    documentEpoch: 0,
    redactionGesture: false,
    setRedactionGesture: (redactionGesture) => set({ redactionGesture }),
    ...selection([]),
    ...idle,
    ...idlePreset,
    ...presetCommands(
      get,
      set,
      () => !!editSession,
      rejectEdit,
      (project, preset) =>
        commit(project, {
          preset,
          selectedIds: [preset.parent.id],
          action: preset.mode === 'create' ? '应用预设' : '修改预设',
        }),
    ),
    ...privacyCommands(get, set, current, rejectEdit, (source, item) =>
      commit(
        replaceLayer(get().project, {
          ...source,
          redactions: [...(source.redactions ?? []), item],
        }),
        { action: '新增打码区域' },
      ),
    ),
    unlockPresetBackground(id, target) {
      const s = get()
      if (
        s.presetEdit ||
        s.cropDraft ||
        s.privacy ||
        s.redactionGesture ||
        editSession ||
        (s.tool !== 'select' && s.tool !== 'hand') ||
        s.selectedIds.length !== 1 ||
        s.selectedId !== id
      )
        return false
      const layer = s.project.layers.find((l) => l.id === id)
      if (!layer?.preset || !layer.visible || layer.locked) return false
      const background = unlockBackground(layer.preset.background, target)
      if (background === layer.preset.background) return false
      const parent = { ...layer, preset: { ...layer.preset, background } }
      return commit(replaceLayer(s.project, parent), { action: '解锁预设背景' })
    },
    showPresetRedactions(all = false) {
      const s = get()
      const edit = s.presetEdit
      if (
        s.presetGesture ||
        s.cropDraft ||
        s.redactionGesture ||
        s.privacy ||
        editSession ||
        (s.tool !== 'select' && s.tool !== 'hand')
      )
        return false
      const layer =
        edit?.parent ??
        (s.selectedIds.length === 1
          ? s.project.layers.find((l) => l.id === s.selectedId)
          : undefined)
      if (!layer?.preset || !layer.visible || layer.locked) return false
      const preset = showPresetRedactions(
        layer.preset,
        all || edit?.target !== 'image' ? undefined : edit.windowId,
      )
      if (preset === layer.preset) return false
      const parent = { ...layer, preset }
      if (edit?.mode === 'create') {
        set({ presetEdit: { ...edit, parent } })
        return true
      }
      return commit(replaceLayer(s.project, parent), {
        action: '显示打码层',
        preset: edit ? { ...edit, parent } : undefined,
      })
    },
    patchRedaction: (id, changes) => {
      const { project } = get()
      const child = resolveRedaction(project.layers, id)
      const next = child && changeRedaction(child, changes)
      return !!next && commit(replaceLayer(project, next), { action: '修改打码层' })
    },
    pasteRedaction: (sourceId, item) => {
      const { project } = get()
      const source = project.layers.find((l) => l.id === sourceId)
      if (!isImageLayer(source) || !source.visible || source.locked)
        return rejectEdit('粘贴打码层', '请选中一张可见且未锁定的图片')
      try {
        const { layer, id } = insertRedaction(project.layers, source, item)
        return commit(replaceLayer(project, layer), {
          selectedIds: [redactionKey(sourceId, id)],
          action: '粘贴打码层',
        })
      } catch (error) {
        return rejectEdit('粘贴打码层', error)
      }
    },
    previewAdjustments: editAdjustments,
    finishAdjustments: (cancel = false) => {
      if (editSession?.kind === 'adjustments') settleEdit(cancel)
    },
    setAdjustments: (id, changes) => editAdjustments(id, changes, true),
    resetAdjustments: (id) => get().setAdjustments(id, neutral),
    previewDecoration: editDecoration,
    finishDecoration: (cancel = false) => {
      if (editSession?.kind === 'decoration') settleEdit(cancel)
    },
    setDecoration: (id, changes) => editDecoration(id, changes, true),
    resetDecoration: (id) =>
      get().setDecoration(id, { ...defaultDecoration, artFrame: undefined, tape: undefined }),
    ...pickerCommands(get, set),
    snap: true,
    setSnap: (snap) => set({ snap }),
    view: { x: 0, y: 0, zoom: 1 },
    tool: 'select',
    markerStyle: defaultMarker,
    configureMarker: (changes) => {
      const style = { ...get().markerStyle, ...changes }
      if (!Number.isFinite(style.diameter) || !validMarkerColor(style.color)) return
      set({ markerStyle: { ...style, diameter: markerDiameter(style.diameter) } })
    },
    placeMarker: (point) => {
      const { tool, project, markerStyle } = get()
      if (tool !== 'marker' || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return
      const number = nextMarkerNumber(project.layers)
      if (!number) return
      const marker = makeMarker(markerStyle, number, point)
      append([marker], 'draw')
    },
    annotationStyle: defaultAnnotation,
    configureAnnotation: (changes) => {
      const current = get().annotationStyle
      const kind = changes.kind ?? current.kind
      let base = current
      if (kind !== current.kind) {
        if (isInk(current.kind)) {
          brushStyles.set(current.kind, current)
          base = defaultAnnotation
        }
        if (isInk(kind)) {
          base =
            brushStyles.get(kind) ??
            (kind === 'highlighter'
              ? { ...defaultAnnotation, color: '#ffda32', strokeWidth: 24 }
              : defaultAnnotation)
        }
      }
      set({ annotationStyle: normalizeAnnotation({ ...base, ...changes }) })
    },
    addAnnotation: (layer) => {
      const state = get()
      if (state.tool !== 'annotate' || !layer.annotation || state.cropDraft || state.privacy) return
      const names = new Set(state.project.layers.map((item) => item.name))
      let index = 1
      while (names.has(layer.name + ' ' + index)) index++
      const named = { ...layer, name: layer.name + ' ' + index }
      append([named], layer.ink ? 'draw' : 'last')
    },
    dirty: false,
    canUndo: false,
    canRedo: false,
    textFocus: null,
    select: (id) => get().selectMany(id ? [id] : []),
    editGroupMember: (id) => {
      const state = get()
      if (
        state.tool !== 'select' ||
        state.cropDraft ||
        state.privacy ||
        state.redactionGesture ||
        state.presetEdit
      )
        return
      const { layers } = state.project
      const member = layers.find((l) => l.id === id)
      if (!member || !canEditGroupMember(layers, member)) return
      if (member.text) return state.requestTextEdit(id)
      settleEdit()
      set({ ...selection([id]), textFocus: null })
    },
    selectMany: (ids) => {
      if (get().cropDraft || get().presetEdit) return
      settleEdit()
      const child = ids.length === 1 && resolveRedaction(get().project.layers, ids[0])
      const next = child ? [child.id] : expand(ids)
      const { selectedIds: prev, tool } = get()
      if (get().privacy || next.length !== prev.length || next.some((id, i) => id !== prev[i]))
        set({
          ...selection(next),
          privacy: null,
          textFocus: null,
          tool: tool === 'text' || (next.length && drawing(tool)) ? 'select' : tool,
        })
    },
    toggle: (id) => {
      const { selectedIds, selectMany } = get()
      if (resolveRedaction(get().project.layers, id)) {
        selectMany(selectedIds.includes(id) ? [] : [id])
        return
      }
      const targets = expand([id])
      selectMany(
        selectedIds.includes(id)
          ? selectedIds.filter((other) => !targets.includes(other))
          : [...selectedIds, id],
      )
    },
    addText: ({ x, y }) => {
      const state = get()
      if (
        state.tool !== 'text' ||
        state.cropDraft ||
        state.privacy ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      )
        return null
      const index = state.project.layers.filter((l) => l.text).length + 1
      const layer = createTextLayer(index, x, y)
      if (!append([layer])) return null
      set({ textFocus: { id: layer.id, seq: ++textFocusSeq } })
      return layer.id
    },
    setText: (id, text) => editText(id, text, false),
    beginTextEdit: (id) => {
      if (get().presetEdit) return
      const target = get().project.layers.find((l) => l.id === id)
      if (!target?.text || target.locked || editSession?.id === id) return
      settleEdit()
      editSession = { kind: 'text', id, before: snapshot(get()) }
    },
    updateTextDraft: (id, text) => editText(id, text, true),
    endTextEdit: () => {
      if (editSession?.kind === 'text') settleEdit()
    },
    requestTextEdit: (id) => {
      const state = get()
      if (state.cropDraft || state.privacy || state.presetEdit) return
      const layer = state.project.layers.find((l) => l.id === id)
      if (!layer?.text || layer.locked || !layer.visible) return
      // A grouped text is edited on its own without dissolving its membership.
      // selectMany would expand the whole group and hide the text panel.
      if (state.selectedIds.length !== 1 || state.selectedId !== id) {
        settleEdit()
        set({ ...selection([id]), privacy: null })
      }
      set({ textFocus: { id, seq: ++textFocusSeq } })
    },
    consumeTextFocus: (seq) => {
      if (get().textFocus?.seq === seq) set({ textFocus: null })
    },
    setTool: (tool) => {
      if (get().presetEdit) return
      if (editSession && editSession.kind !== 'text') settleEdit()
      if (tool === 'picker' || tool === 'text') {
        if (get().cropDraft || get().privacy || get().tool === tool) return
        settleEdit()
        set({ tool, ...emptyPicker, textFocus: null })
      } else if (drawing(tool)) {
        if (get().cropDraft || get().privacy) return
        settleEdit()
        set({ tool, ...selection([]), ...emptyPicker, textFocus: null })
      } else set({ tool, ...emptyPicker, privacy: null })
    },
    setView: (view) => set({ view }),
    zoomTo: (value) => set({ view: viewport(get().project, get().view, value) }),
    patch: (id, changes) => change({ [id]: changes }),
    patchMany: change,
    group: () => regroup(true),
    ungroup: () => regroup(false),
    align: (mode) => {
      const items = selected()
      if (items.length && !items.some((l) => l.locked)) change(layout(get().project, items, mode))
    },
    applyCollage: (options) => {
      const { project, selectedIds, cropDraft, privacy, tool } = get()
      if (cropDraft || privacy || tool === 'picker') throw Error('请先完成当前编辑')
      const ids = new Set(selectedIds)
      const result = collageLayout(
        project.layers.filter((layer) => ids.has(layer.id)),
        options,
      )
      const width = options.fitBoard ? result.width : project.width
      const height = options.fitBoard ? result.height : project.height
      checkSize(width, height)

      const placements = new Map(result.layers.map((layer) => [layer.id, layer]))
      let changed = width !== project.width || height !== project.height
      const layers = project.layers.map((layer) => {
        const next = placements.get(layer.id)
        if (
          !next ||
          (Math.abs(next.x - layer.x) < 1e-8 &&
            Math.abs(next.y - layer.y) < 1e-8 &&
            Math.abs(next.width - layer.width) < 1e-8 &&
            Math.abs(next.height - layer.height) < 1e-8 &&
            sameDecoration(next.decoration, layer.decoration))
        )
          return layer
        changed = true
        return next
      })
      if (!changed) return
      if (commit({ ...project, width, height, layers }) && options.fitBoard) get().zoomTo('fit')
    },
    rearrangeArt: (options) => arrange(options),
    applyArtStyle: (recipe, seed) => arrange({ ...recipe, seed }, recipe),
    beginCrop: () => {
      settleEdit()
      const l = current()
      if (l)
        set({
          ...emptyPicker,
          privacy: null,
          cropDraft: l.crop ?? whole,
          cropRatio: null,
          tool: 'select',
        })
    },
    setCropRatio: (ratio) => {
      const l = current(),
        c = get().cropDraft
      if (!l || !c) return
      if (ratio === null) set({ cropRatio: null })
      else if (Number.isFinite(ratio) && ratio > 0)
        set({ cropRatio: ratio, cropDraft: fitRatio(fullFrame(l), whole, ratio) })
    },
    setCropDraft: (crop) => {
      if (get().cropDraft && validCrop(crop)) set({ cropDraft: crop })
    },
    cancelCrop: () => set(idle),
    applyCrop: () => {
      const l = current(),
        crop = get().cropDraft
      if (!l || !crop) return
      const old = l.crop ?? whole
      if (
        old.x === crop.x &&
        old.y === crop.y &&
        old.width === crop.width &&
        old.height === crop.height
      )
        return set(idle)
      const next = cropFrame(fullFrame(l), crop)
      commit(replaceLayer(get().project, next), { finishCrop: true, action: '应用裁剪' })
    },
    resetCrop: () => {
      const l = current()
      if (!l) return
      if (!l.crop) return set(idle)
      commit(replaceLayer(get().project, fullFrame(l)), { finishCrop: true, action: '恢复原图框' })
    },
    add: append,
    remove: (id, prepareCut) => {
      const { project, selectedIds } = get()
      const child = resolveRedaction(project.layers, id)
      if (child) return removeChild(child, prepareCut)
      const items = selected(id)
      if (!items.length || get().presetEdit) return false
      const dissolving = items.some((l) => l.preset)
      if (prepareCut && dissolving) return rejectEdit('剪切图层', '请先解除预设，再剪切图片')
      for (const item of items) {
        const error = removalError(item)
        if (error) return rejectEdit('删除图层', error)
      }
      const removed = new Set(items.map((layer) => layer.id))
      if (dissolving) {
        const layers: Layer[] = []
        const released: string[] = []
        try {
          for (const layer of project.layers) {
            if (!removed.has(layer.id)) layers.push(layer)
            else if (layer.preset) {
              for (const item of layer.preset.windows) {
                const image = releasePicture(layer, layer.preset, item.id)
                layers.push(image)
                released.push(image.id)
              }
            }
          }
        } catch (error) {
          return rejectEdit('解除预设', error)
        }
        // Keep V3 even after the last preset: the authorized file remains the same version.
        return commit(
          { ...project, layers },
          {
            selectedIds: selectedIds.some((key) => removed.has(key)) ? released : selectedIds,
            action: '解除预设',
          },
        )
      }
      const layers = project.layers.filter((layer) => !removed.has(layer.id))
      // A short legacy ID can grow to a UUID. Before replacing the clipboard, ensure
      // the remapped selection fits by itself on an empty board of the same size.
      const prepare =
        prepareCut &&
        (() => {
          try {
            const { version, width, height } = project
            checkProjectEdit(project, {
              version,
              width,
              height,
              layers: copyLayers(items, [], 'paste'),
            })
          } catch (error) {
            return rejectEdit('剪切图层', error)
          }
          return prepareCut()
        })
      return commit(
        { ...project, layers },
        {
          selectedIds: selectionAfterRemoval(
            project.layers,
            selectedIds.map((key) => {
              const owner = resolveRedaction(project.layers, key)?.sourceId
              return owner && removed.has(owner) ? owner : key
            }),
            removed,
          ),
          action: prepareCut ? '剪切图层' : '删除图层',
          prepareCut: prepare,
        },
      )
    },
    duplicate: (id) => {
      const child = resolveRedaction(get().project.layers, id)
      if (child) {
        if (!child.locked) get().pasteRedaction(child.sourceId, child.value)
        return
      }
      const sources = selected(id)
      if (!sources.length || sources.some((l) => l.locked)) return
      let items: Layer[]
      try {
        items = copyLayers(sources, get().project.layers, 'duplicate')
      } catch (error) {
        return rejectEdit('复制图层', error)
      }
      append(items, 'duplicate')
    },
    moveTo: (id, target, above) => {
      const { layers } = get().project
      const child = resolveRedaction(layers, id)
      if (!child) return move(selected(id), target, above)
      const dest = resolveRedaction(layers, target)
      if (dest?.source === child.source && id !== target)
        moveChild(child, dest.index + Number(above) - Number(child.index < dest.index))
    },
    reorder: (id, direction) => {
      const { layers } = get().project
      const child = resolveRedaction(layers, id)
      if (child) return moveChild(child, child.index + direction)
      const items = selected(id)
      if (!items.length) return
      const at = layers.indexOf(direction === 1 ? items[items.length - 1] : items[0])
      const target = layers[at + direction]
      if (target) move(items, target.id, direction === 1)
    },
    resize: (width, height) => {
      checkSize(width, height)
      const { project } = get()
      if (width === project.width && height === project.height) return
      if (commit({ ...project, width, height })) get().zoomTo('fit')
    },
    undo: () => step(before, after),
    redo: () => step(after, before),
    loadProject: replaceDocument,
    markSaved: (project) => {
      initial = project
      set({ dirty: get().project !== initial })
    },
    invalidateSavepoint: () => {
      initial = null
      set({ dirty: true })
    },
    reset: () => replaceDocument(blankProject()),
  }
})
