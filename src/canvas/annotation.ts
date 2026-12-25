import type { Canvas } from 'fabric'
import { makeMarker, nextMarkerNumber } from '../marker'
import { makeAnnotation } from '../annotation'
import { drawInk, inkOpacity, isInk, makeInk } from '../ink'
import { appendSamples } from './inkGesture'
import { useEditor } from '../core/store'
import type { Layer, UV } from '../model'
import { drawLayer } from '../render'

// Navigation owns Space and middle-button pans first. The draft stays off the
// document, so a cancelled gesture never allocates a history entry.
export function attachAnnotation(canvas: Canvas) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const capture = { capture: true, signal: abort.signal }
  const scene = (event: PointerEvent) => canvas.getScenePoint(event)
  let drag: { id: number; start: UV; end: UV; draft: Layer | null; points?: UV[] } | undefined

  function cancel() {
    if (!drag) return
    const { id } = drag
    drag = undefined
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
    canvas.requestRenderAll()
  }
  function update(shift: boolean) {
    if (!drag || drag.points) return
    if (drag.draft?.marker) {
      drag.draft = { ...drag.draft, x: drag.end.x, y: drag.end.y }
      canvas.requestRenderAll()
      return
    }
    drag.draft = makeAnnotation(useEditor.getState().annotationStyle, drag.start, drag.end, shift)
    canvas.requestRenderAll()
  }
  el.addEventListener(
    'pointerdown',
    (e) => {
      const { tool } = useEditor.getState()
      if (tool !== 'annotate' && tool !== 'marker') return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (!e.isPrimary || e.button !== 0 || drag || el.closest('[inert]')) return
      // preventDefault suppresses the usual blur. Flush pending style edits first.
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
      const start = scene(e)
      const state = useEditor.getState()
      if (state.tool !== tool) return
      let draft: Layer | null = null
      if (tool === 'marker') {
        const number = nextMarkerNumber(state.project.layers)
        if (!number) return
        draft = makeMarker(state.markerStyle, number, start)
      }
      const points = !draft && isInk(state.annotationStyle.kind) ? [start] : undefined
      el.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, start, end: start, draft, points }
      if (points || draft) canvas.requestRenderAll()
    },
    capture,
  )
  el.addEventListener(
    'pointermove',
    (e) => {
      const { tool } = useEditor.getState()
      if (tool !== 'annotate' && tool !== 'marker') return
      e.stopImmediatePropagation()
      if (drag?.id !== e.pointerId) return
      if (drag.points) {
        appendSamples(drag.points, e, scene)
        // Fabric coalesces requests into a single render per animation frame.
        canvas.requestRenderAll()
        return
      }
      drag.end = scene(e)
      update(e.shiftKey)
    },
    capture,
  )
  el.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.id !== e.pointerId) return
      e.stopImmediatePropagation()
      const { start, points, draft } = drag
      cancel()
      if (e.button !== 0 || el.closest('[inert]')) return
      if (draft?.marker) {
        useEditor.getState().placeMarker(scene(e))
        return
      }
      const { annotationStyle, addAnnotation } = useEditor.getState()
      if (points) appendSamples(points, e, scene)
      const layer = points
        ? makeInk(annotationStyle, points)
        : makeAnnotation(annotationStyle, start, scene(e), e.shiftKey)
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
      s.markerStyle !== prev.markerStyle ||
      s.annotationStyle !== prev.annotationStyle
    )
      cancel()
  })
  const off = canvas.on('after:render', ({ ctx }) => {
    if (!drag || ctx !== canvas.getContext()) return
    const { points, draft: layer } = drag
    ctx.save()
    ctx.transform(...canvas.viewportTransform)
    if (points) {
      const style = useEditor.getState().annotationStyle
      ctx.globalAlpha = inkOpacity(style.kind)
      drawInk(ctx, points, style)
    } else if (layer) {
      ctx.translate(layer.x, layer.y)
      ctx.rotate((layer.rotation * Math.PI) / 180)
      ctx.globalAlpha = layer.opacity
      drawLayer(ctx, layer)
    }
    ctx.restore()
  })
  return () => {
    abort.abort()
    unsubscribe()
    off()
    cancel()
  }
}
