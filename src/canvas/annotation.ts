import type { Canvas } from 'fabric'
import { makeAnnotation } from '../annotation'
import { useEditor } from '../core/store'
import type { Layer, UV } from '../model'
import { drawLayer } from '../render'

// Navigation owns Space and middle-button pans first. The draft stays off the
// document, so a cancelled gesture never allocates a history entry.
export function attachAnnotation(canvas: Canvas) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const capture = { capture: true, signal: abort.signal }
  let drag: { id: number; start: UV; end: UV; draft: Layer | null } | undefined

  function cancel() {
    if (!drag) return
    const { id } = drag
    drag = undefined
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
    canvas.requestRenderAll()
  }
  function update(shift: boolean) {
    if (!drag) return
    drag.draft = makeAnnotation(useEditor.getState().annotationStyle, drag.start, drag.end, shift)
    canvas.requestRenderAll()
  }
  el.addEventListener(
    'pointerdown',
    (e) => {
      if (useEditor.getState().tool !== 'annotate') return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (!e.isPrimary || e.button !== 0 || drag || el.closest('[inert]')) return
      // preventDefault suppresses the usual blur. Flush pending style edits first.
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
      const start = canvas.getScenePoint(e)
      el.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, start, end: start, draft: null }
    },
    capture,
  )
  el.addEventListener(
    'pointermove',
    (e) => {
      if (useEditor.getState().tool !== 'annotate') return
      e.stopImmediatePropagation()
      if (drag?.id !== e.pointerId) return
      drag.end = canvas.getScenePoint(e)
      update(e.shiftKey)
    },
    capture,
  )
  el.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.id !== e.pointerId) return
      e.stopImmediatePropagation()
      const { start } = drag
      cancel()
      if (e.button !== 0 || el.closest('[inert]')) return
      const { annotationStyle, addAnnotation } = useEditor.getState()
      const layer = makeAnnotation(annotationStyle, start, canvas.getScenePoint(e), e.shiftKey)
      if (layer) addAnnotation(layer)
    },
    capture,
  )
  function lost(e: PointerEvent) {
    if (e.pointerId === drag?.id) cancel()
  }
  el.addEventListener('pointercancel', lost, capture)
  el.addEventListener('lostpointercapture', lost, capture)
  window.addEventListener('blur', cancel, capture)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!drag) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') cancel()
      else if (e.key === 'Shift' && !e.repeat) update(true)
    },
    capture,
  )
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'Shift') update(e.shiftKey)
    },
    capture,
  )
  const unsubscribe = useEditor.subscribe((s, prev) => {
    if (
      s.tool !== prev.tool ||
      s.view !== prev.view ||
      s.project !== prev.project ||
      s.annotationStyle !== prev.annotationStyle
    )
      cancel()
  })
  const off = canvas.on('after:render', ({ ctx }) => {
    const layer = drag?.draft
    if (!layer || ctx !== canvas.getContext()) return
    ctx.save()
    ctx.transform(...canvas.viewportTransform)
    ctx.translate(layer.x, layer.y)
    ctx.rotate((layer.rotation * Math.PI) / 180)
    ctx.globalAlpha = layer.opacity
    drawLayer(ctx, layer)
    ctx.restore()
  })
  return () => {
    abort.abort()
    unsubscribe()
    off()
    cancel()
  }
}
