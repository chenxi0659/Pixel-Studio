import type { Canvas } from 'fabric'
import { minimumZoom, useEditor } from '../core/store'
import { zoomAt } from './coordinates'

export function attachNavigation(
  canvas: Canvas,
  onPan: () => void,
  zoomContent: (event: WheelEvent, factor: number) => boolean,
) {
  const target = canvas.upperCanvasEl
  const abort = new AbortController()
  const { signal } = abort
  const capture = { capture: true, signal }
  let space = false
  let pan: { id: number; x: number; y: number } | null = null
  const hand = () => space || useEditor.getState().tool === 'hand'
  const cursor = () => {
    const { tool } = useEditor.getState()
    let idle = canvas.defaultCursor
    if (tool === 'text') idle = 'text'
    else if (tool === 'annotate' || tool === 'marker' || tool === 'picker') idle = 'crosshair'
    canvas.setCursor(pan ? 'grabbing' : hand() ? 'grab' : idle)
  }
  const stop = () => {
    if (pan && target.hasPointerCapture(pan.id)) target.releasePointerCapture(pan.id)
    pan = null
    cursor()
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code !== 'Space' || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return
      if (
        e.isComposing ||
        document.querySelector('[role=menu],[role=dialog],[role=alertdialog]') ||
        (e.target instanceof Element &&
          e.target.closest(
            'input,textarea,select,[contenteditable=true],[role=slider],[role=menu],[role=dialog]',
          ))
      )
        return
      e.preventDefault()
      onPan()
      space = true
      cursor()
    },
    { signal },
  )
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') {
        space = false
        cursor()
      }
    },
    { signal },
  )
  window.addEventListener(
    'blur',
    () => {
      space = false
      stop()
    },
    { signal },
  )

  // Take the whole gesture before Fabric starts a selection or a transform.
  target.addEventListener(
    'pointerdown',
    (e) => {
      if (pan || useEditor.getState().presetGesture) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (!e.isPrimary || (!hand() && e.button !== 1)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      onPan()
      target.setPointerCapture(e.pointerId)
      const { view } = useEditor.getState()
      pan = { id: e.pointerId, x: e.clientX - view.x, y: e.clientY - view.y }
      cursor()
    },
    capture,
  )
  target.addEventListener(
    'pointermove',
    (e) => {
      if (!pan && !hand()) return
      e.stopImmediatePropagation()
      cursor()
      if (pan?.id === e.pointerId) {
        const { view, setView } = useEditor.getState()
        setView({ ...view, x: e.clientX - pan.x, y: e.clientY - pan.y })
      }
    },
    capture,
  )
  target.addEventListener(
    'lostpointercapture',
    (e) => {
      if (pan?.id === e.pointerId) stop()
    },
    capture,
  )
  target.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (pan || e.buttons) return
      const { view, setView, project } = useEditor.getState()
      const bounds = target.getBoundingClientRect()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? bounds.height : 1
      const factor = Math.exp(-e.deltaY * unit * 0.0018)
      if (!hand() && zoomContent(e, factor)) return
      if (useEditor.getState().presetGesture) return
      setView(
        zoomAt(
          { x: e.clientX - bounds.left, y: e.clientY - bounds.top },
          view,
          view.zoom * factor,
          minimumZoom(project),
        ),
      )
    },
    { ...capture, passive: false },
  )
  cursor()
  // An older Fabric gesture can reset the cursor after switching tools mid-drag.
  const offRelease = canvas.on('mouse:up', () => {
    if (useEditor.getState().tool !== 'select') cursor()
  })
  const unsubscribe = useEditor.subscribe((state, old) => {
    if (state.tool !== old.tool) cursor()
  })
  return {
    active: () => !!pan || hand(),
    dispose() {
      offRelease()
      unsubscribe()
      abort.abort()
      stop()
    },
  }
}
