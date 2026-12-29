import { util, type Canvas, type FabricObject } from 'fabric'
import { useEditor } from '../core/store'
import type { Layer } from '../model'

type Picture = FabricObject & { layer: Layer }

// Only the render adapter sees preview changes. History receives one patch on release.
export function attachInnerMove(canvas: Canvas, selected: () => Picture | undefined) {
  const target = canvas.upperCanvasEl
  const controller = new AbortController()
  const options = { signal: controller.signal, capture: true }
  let cancel: (() => void) | undefined
  target.addEventListener(
    'pointerdown',
    (e) => {
      if (cancel) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (!e.isPrimary || e.button !== 0 || !e.altKey || !(e.ctrlKey || e.metaKey)) return
      const obj = selected()
      if (!obj || !obj.layer.mask || canvas.findTarget(e).target !== obj) return
      // Only consume the gesture once it qualifies as mask-content dragging; otherwise let
      // the regular Ctrl/Shift selection handler in engine.ts see the same pointerdown.
      e.preventDefault()
      e.stopImmediatePropagation()
      const original = obj.layer
      let draft = original
      const inverse = util.invertTransform(obj.calcTransformMatrix())
      const local = (ev: PointerEvent) => canvas.getScenePoint(ev).transform(inverse)
      const start = local(e)
      const gesture = new AbortController()
      const listener = { capture: true, signal: gesture.signal }
      target.setPointerCapture(e.pointerId)
      canvas.setCursor('grabbing')
      function finish(commit = false) {
        if (!obj || gesture.signal.aborted) return
        gesture.abort()
        cancel = undefined
        unsubscribe()
        if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId)
        canvas.setCursor('default')
        if (obj.layer === draft) obj.layer = original
        canvas.requestRenderAll()
        if (commit && draft !== original)
          useEditor.getState().patch(original.id, { innerX: draft.innerX, innerY: draft.innerY })
      }
      cancel = () => finish()
      const unsubscribe = useEditor.subscribe((s, old) => {
        if (
          s.project !== old.project ||
          s.selectedIds !== old.selectedIds ||
          s.cropDraft ||
          s.tool !== old.tool
        )
          finish()
      })
      window.addEventListener('blur', cancel, listener)
      target.addEventListener(
        'lostpointercapture',
        (ev) => {
          if (ev.pointerId === e.pointerId) finish()
        },
        listener,
      )
      window.addEventListener(
        'keydown',
        (event) => {
          if (['Control', 'Alt', 'Meta', 'Shift'].includes(event.key)) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopImmediatePropagation()
          }
          finish()
        },
        listener,
      )
      target.addEventListener(
        'pointermove',
        (ev) => {
          if (ev.pointerId !== e.pointerId) return
          ev.stopImmediatePropagation()
          const delta = local(ev).subtract(start)
          draft = {
            ...original,
            innerX: Math.max(-1, Math.min(1, (original.innerX ?? 0) + delta.x / original.width)),
            innerY: Math.max(-1, Math.min(1, (original.innerY ?? 0) + delta.y / original.height)),
          }
          obj.layer = draft
          canvas.requestRenderAll()
        },
        listener,
      )
      target.addEventListener(
        'pointerup',
        (ev) => {
          if (ev.pointerId === e.pointerId) finish(true)
        },
        listener,
      )
    },
    options,
  )
  return () => {
    cancel?.()
    controller.abort()
  }
}
