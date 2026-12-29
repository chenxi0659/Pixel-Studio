import type { Canvas } from 'fabric'
import { useEditor } from '../core/store'
import type { View } from '../model'
import { toProject } from './coordinates'

// Measure the whole gesture in CSS pixels, including excursions that the
// browser coalesced into a move back to the starting point.
function dragged(start: PointerEvent, event: PointerEvent) {
  const far = (e: PointerEvent) =>
    Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 4
  return far(event) || event.getCoalescedEvents?.().some(far)
}

// Capture can deliver releases outside the workspace. The artboard itself
// does not limit placement, so negative project coordinates are valid.
export function textClickPoint(
  start: PointerEvent,
  end: PointerEvent,
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  view: View,
) {
  if (dragged(start, end)) return null
  const x = end.clientX - bounds.left
  const y = end.clientY - bounds.top
  if (x < 0 || x >= bounds.width || y < 0 || y >= bounds.height) return null
  return toProject({ x, y }, view)
}

export function attachTextPlacement(canvas: Canvas) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const options = { capture: true, signal: abort.signal }
  let press: PointerEvent | undefined
  const blocked = () =>
    el.closest('[inert]') ||
    document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')

  function cancel() {
    if (!press) return
    const { pointerId } = press
    press = undefined
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)
  }

  el.addEventListener(
    'pointerdown',
    (e) => {
      if (useEditor.getState().tool !== 'text') return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (press) return cancel()
      if (!e.isPrimary || e.button !== 0 || blocked()) return
      // preventDefault suppresses the normal blur. Commit any pending field first.
      const field = document.activeElement
      if (field instanceof HTMLElement && field.matches('input,textarea,select')) field.blur()
      if (useEditor.getState().tool !== 'text') return
      el.setPointerCapture(e.pointerId)
      press = e
    },
    options,
  )
  el.addEventListener(
    'pointermove',
    (e) => {
      if (useEditor.getState().tool !== 'text') return
      e.stopImmediatePropagation()
      if (press?.pointerId === e.pointerId && (e.buttons !== 1 || dragged(press, e))) cancel()
    },
    options,
  )
  el.addEventListener(
    'pointerup',
    (e) => {
      if (press?.pointerId !== e.pointerId) return
      e.stopImmediatePropagation()
      const start = press
      cancel()
      if (!e.isPrimary || e.button !== 0 || blocked()) return
      const state = useEditor.getState()
      if (state.tool !== 'text') return
      // Resolve before addText opens the inspector and changes the viewport.
      const point = textClickPoint(start, e, el.getBoundingClientRect(), state.view)
      if (point) state.addText(point)
    },
    options,
  )
  function lost(e: PointerEvent) {
    if (press?.pointerId === e.pointerId) cancel()
  }
  el.addEventListener('lostpointercapture', lost, options)
  el.addEventListener('pointercancel', lost, options)
  // Pointer capture survives a keyboard-opened dialog, even if it closes before release.
  document.addEventListener('focusin', cancel, options)
  window.addEventListener('blur', cancel, { signal: abort.signal })
  const unsubscribe = useEditor.subscribe((state, old) => {
    if (state.tool !== old.tool || state.project !== old.project || state.view !== old.view) cancel()
  })
  return {
    cancel,
    dispose() {
      abort.abort()
      unsubscribe()
      cancel()
    },
  }
}
