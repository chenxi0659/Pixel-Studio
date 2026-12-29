import type { Editor, Layer, Privacy, Redaction, RedactionOptions } from '../model'
import { validCrop } from './crop'
import { isImageLayer } from './references'
import { objectIdAllocator } from './copyLayers'
import { emptyPicker } from './picker'

export const defaults: Privacy = {
  kind: 'rect',
  effect: 'solid',
  color: '#111111',
  strength: 16,
  brushSize: 40,
  activeId: null,
}

function options({ effect, color, strength, brushSize }: RedactionOptions) {
  return { effect, color, strength, brushSize }
}

export function reconcilePrivacy(settings: Privacy | null, layer?: Layer): Privacy | null {
  // The caller has already checked single selection. V1 permits a group with just one image.
  if (!settings || !isImageLayer(layer) || !layer.visible || layer.locked) return null
  const current = layer.redactions?.find((r) => r.id === settings.activeId)
  return current
    ? { ...options(current), kind: current.kind, activeId: current.id }
    : { ...settings, activeId: null }
}

export function privacyCommands(
  get: () => Editor,
  set: (s: Partial<Editor>) => void,
  current: () => Layer | undefined,
  rejectEdit: (action: string, error: unknown) => void,
): Pick<
  Editor,
  | 'privacy'
  | 'beginPrivacy'
  | 'endPrivacy'
  | 'selectRedaction'
  | 'configurePrivacy'
  | 'addRedaction'
  | 'removeRedaction'
> {
  return {
    privacy: null,
    beginPrivacy: () => {
      get().finishAdjustments()
      get().finishDecoration()
      if (current() && !get().cropDraft)
        set({ ...emptyPicker, privacy: { ...defaults }, tool: 'select' })
    },
    endPrivacy: () => set({ privacy: null }),
    selectRedaction: (id) => {
      const p = get().privacy
      if (p) set({ privacy: reconcilePrivacy({ ...p, activeId: id }, current()) })
    },
    configurePrivacy: (changes) => {
      const { privacy: p, patch } = get(),
        l = current()
      if (!p || !l) return
      const next = { ...p, ...changes }
      if (
        !/^#[0-9a-f]{6}$/i.test(next.color) ||
        ![next.strength, next.brushSize].every(Number.isFinite)
      )
        return
      next.strength = Math.max(2, Math.min(80, Math.round(next.strength)))
      next.brushSize = Math.max(2, Math.min(300, Math.round(next.brushSize)))
      if (next.kind !== p.kind) next.activeId = null
      if (!next.activeId) {
        set({ privacy: next })
        return
      }
      const active = l.redactions?.find((r) => r.id === next.activeId)
      if (
        !active ||
        Object.entries(options(next)).every(
          ([key, value]) => active[key as keyof RedactionOptions] === value,
        )
      )
        return
      patch(l.id, {
        redactions: l.redactions?.map((r) => (r === active ? { ...r, ...options(next) } : r)),
      })
    },
    addRedaction: (region) => {
      const { privacy: p, patch } = get(),
        l = current()
      if (!p || !l) return
      if (
        region.kind === 'rect'
          ? !validCrop(region.rect)
          : !region.points.length ||
            region.points.some(({ x, y }) => !(x >= 0 && x <= 1 && y >= 0 && y <= 1))
      )
        return
      let id: string
      try {
        id = objectIdAllocator([l])()
      } catch (error) {
        return rejectEdit('新增打码区域', error)
      }
      const item: Redaction = { ...structuredClone(region), ...options(p), id }
      if (patch(l.id, { redactions: [...(l.redactions ?? []), item] }))
        get().selectRedaction(item.id)
    },
    removeRedaction: (id) => {
      const l = current()
      if (!get().privacy || !l?.redactions?.some((r) => r.id === id)) return
      get().patch(l.id, { redactions: l.redactions.filter((r) => r.id !== id) })
    },
  }
}
