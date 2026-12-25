import type { Canvas } from 'fabric'
import { useEditor } from '../core/store'
import { createSampler } from '../sampler'
import { toProject } from './coordinates'

// Navigation has priority over this capture listener. The sampled surface is
// separate from Fabric, so controls and the workspace never contribute pixels.
export function attachPicker(canvas: Canvas) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const options = { capture: true, signal: abort.signal }
  const sampler = createSampler()
  const active = () => useEditor.getState().tool === 'picker'
  let pointer: number | null = null
  let pending: PointerEvent | null = null
  let frame: number | null = null

  function clearFrame() {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    pending = null
  }

  function release() {
    const id = pointer
    pointer = null
    if (id !== null && el.hasPointerCapture(id)) el.releasePointerCapture(id)
  }

  function cancel() {
    clearFrame()
    release()
    const state = useEditor.getState()
    if (state.tool === 'picker' && state.hoverPixel) state.previewPixel(null)
  }

  function sample(event: PointerEvent, commit: boolean) {
    if (!active() || el.closest('[inert]')) return
    const state = useEditor.getState()
    // Pointer capture also delivers events over the property panel. A
    // release outside the viewport must not sample a hidden artboard pixel.
    const bounds = el.getBoundingClientRect()
    const { clientX: x, clientY: y } = event
    if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) {
      state.previewPixel(null)
      return
    }
    try {
      // A fractional DPR rounds the backing size. Invert the CSS viewport
      // directly so that rounding cannot shift a pick across a pixel edge.
      const point = toProject({ x: x - bounds.left, y: y - bounds.top }, state.view)
      const pixel = sampler.read(state.project, point)
      state.previewPixel(pixel)
      if (commit && pixel) state.pickPixel(pixel)
    } catch (error) {
      sampler.dispose()
      state.previewPixel(null, error instanceof Error ? error.message : '无法读取画板颜色')
    }
  }

  function schedule(event: PointerEvent) {
    pending = event
    if (frame !== null) return
    frame = requestAnimationFrame(() => {
      const event = pending
      frame = null
      pending = null
      if (event) sample(event, false)
    })
  }

  el.addEventListener(
    'pointerdown',
    (event) => {
      if (!active()) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (!event.isPrimary || event.button !== 0 || pointer !== null || el.closest('[inert]'))
        return
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
      if (!active()) return
      pointer = event.pointerId
      el.setPointerCapture(pointer)
      schedule(event)
    },
    options,
  )
  el.addEventListener(
    'pointermove',
    (event) => {
      if (!active()) return
      event.stopImmediatePropagation()
      if (event.isPrimary && (pointer === null || pointer === event.pointerId)) schedule(event)
    },
    options,
  )
  el.addEventListener(
    'pointerup',
    (event) => {
      if (pointer !== event.pointerId) return
      event.stopImmediatePropagation()
      clearFrame()
      release()
      if (event.button === 0) sample(event, true)
    },
    options,
  )
  function lost(event: PointerEvent) {
    if (pointer === event.pointerId) cancel()
  }
  el.addEventListener('lostpointercapture', lost, options)
  el.addEventListener('pointercancel', lost, options)
  el.addEventListener(
    'pointerleave',
    () => {
      if (active() && pointer === null) cancel()
    },
    options,
  )
  window.addEventListener('blur', cancel, options)
  const unsubscribe = useEditor.subscribe((state, old) => {
    if (old.tool !== 'picker') return
    if (state.tool !== old.tool || state.project !== old.project) {
      cancel()
      sampler.dispose()
    } else if (state.view !== old.view) cancel()
  })
  return {
    cancel,
    dispose() {
      unsubscribe()
      abort.abort()
      cancel()
      sampler.dispose()
    },
  }
}
