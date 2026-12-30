import type { Editor, PresetEdit, Project } from '../model'
import { PRESET_DOCUMENT_VERSION } from '../project/schema'
import { changePreset, presetLayers, resumePreset, startPreset } from './presetEdit'
import { changePicture, previewReflow } from './presetReflow'

export const idlePreset = { presetEdit: null, presetGesture: null }

function available(state: Editor) {
  return (
    !state.presetEdit &&
    !state.cropDraft &&
    !state.privacy &&
    !state.redactionGesture &&
    (state.tool === 'select' || state.tool === 'hand')
  )
}

export function presetCommands(
  get: () => Editor,
  set: (partial: Partial<Editor>) => void,
  hasLiveInput: () => boolean,
  reject: (action: string, error: unknown) => false,
  publish: (project: Project, edit: PresetEdit) => boolean,
): Pick<
  Editor,
  | 'beginPreset'
  | 'beginPresetReflow'
  | 'changePresetPicture'
  | 'editPreset'
  | 'selectPresetWindow'
  | 'updatePreset'
  | 'beginPresetGesture'
  | 'previewPresetGesture'
  | 'finishPresetGesture'
  | 'applyPreset'
  | 'exitPreset'
> {
  function commit(edit: PresetEdit) {
    const { project } = get()
    const layers = presetLayers(project.layers, edit)
    return publish({ ...project, version: PRESET_DOCUMENT_VERSION, layers }, edit)
  }

  return {
    beginPreset(slots) {
      const state = get()
      if (!available(state) || hasLiveInput()) return false
      try {
        const presetEdit = startPreset(state.project.layers, state.selectedIds, slots)
        set({ presetEdit, tool: 'select', textFocus: null })
        return true
      } catch (error) {
        return reject('预览预设', error)
      }
    },
    beginPresetReflow(change, slots) {
      const { presetEdit, presetGesture, project } = get()
      if (presetEdit?.mode !== 'edit' || presetGesture || hasLiveInput()) return false
      try {
        set({ presetEdit: previewReflow(project.layers, presetEdit, change, slots) })
        return true
      } catch (error) {
        return reject('预览重排', error)
      }
    },
    changePresetPicture(change) {
      const { presetEdit, presetGesture, project } = get()
      if (presetEdit?.mode !== 'edit' || presetGesture || hasLiveInput()) return false
      try {
        const { edit, layers } = changePicture(project.layers, presetEdit, change)
        return publish({ ...project, layers }, edit)
      } catch (error) {
        return reject('更换预设图片', error)
      }
    },
    editPreset(id, windowId) {
      const state = get()
      if (!available(state) || hasLiveInput()) return false
      const presetEdit = resumePreset(
        state.project.layers.find((l) => l.id === id),
        windowId,
      )
      if (!presetEdit) return false
      set({ presetEdit, tool: 'select', textFocus: null, selectedIds: [id], selectedId: id })
      return true
    },
    selectPresetWindow(windowId, target) {
      const { presetEdit, presetGesture } = get()
      const item = presetEdit?.parent.preset.windows.find((w) => w.id === windowId)
      if (!presetEdit || presetGesture || !item || !item.image.visible || item.image.locked) return
      if (presetEdit.windowId !== windowId || presetEdit.target !== target)
        set({ presetEdit: { ...presetEdit, windowId, target } })
    },
    updatePreset(change) {
      const { presetEdit, presetGesture, project } = get()
      if (!presetEdit || presetGesture) return false
      try {
        const next = changePreset(project.layers, presetEdit, change)
        // Reselecting the current layout is a successful choice, with no history entry.
        if (next === presetEdit) return change.kind === 'layout'
        if (next.mode === 'edit') return commit(next)
        set({ presetEdit: next })
        return true
      } catch (error) {
        return reject('修改预设', error)
      }
    },
    beginPresetGesture() {
      const { presetEdit, presetGesture } = get()
      if (!presetEdit || presetGesture) return false
      set({ presetGesture: presetEdit.parent })
      return true
    },
    previewPresetGesture(motion) {
      const { presetEdit, presetGesture, project } = get()
      if (!presetEdit || !presetGesture) return
      const base = { ...presetEdit, parent: presetGesture }
      try {
        const next = changePreset(project.layers, base, motion)
        if (next.parent !== presetEdit.parent) set({ presetEdit: next })
      } catch (error) {
        // Never commit an earlier valid sample when the release itself is invalid.
        set({ presetEdit: base })
        reject('调整预设', error)
      }
    },
    finishPresetGesture(cancel = false) {
      const { presetEdit, presetGesture } = get()
      if (!presetEdit || !presetGesture) return
      const changed = presetEdit.parent !== presetGesture
      if (!cancel && changed && presetEdit.mode === 'edit' && commit(presetEdit)) return
      const revert = cancel || presetEdit.mode === 'edit'
      set({
        presetGesture: null,
        presetEdit: revert ? { ...presetEdit, parent: presetGesture } : presetEdit,
      })
    },
    applyPreset() {
      const { presetEdit, presetGesture } = get()
      return presetEdit?.mode === 'create' && !presetGesture && commit(presetEdit)
    },
    exitPreset() {
      const { presetGesture, presetEdit } = get()
      if (presetGesture) get().finishPresetGesture(true)
      else if (presetEdit) set({ ...idlePreset, presetEdit: presetEdit.reflow?.previous ?? null })
    },
  }
}
