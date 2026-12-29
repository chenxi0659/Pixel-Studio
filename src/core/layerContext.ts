/** Fabric resolves the hit; the shell handles the same native event after it bubbles. */
export const canvasContextTargets = new WeakMap<Event, string>()

/** A contextmenu event only reports the requesting pointer's buttons. Guard both
 * entry points while another pointer is dragging, even outside the original element. */
export function trackContextPointers(pointers: Set<number>) {
  const controller = new AbortController()
  const capture = { capture: true, signal: controller.signal }
  let chord = false
  window.addEventListener(
    'pointerdown',
    (e) => {
      chord = false
      if (e.button !== 2) pointers.add(e.pointerId)
    },
    capture,
  )
  const release = (e: PointerEvent) => pointers.delete(e.pointerId)
  // Windows may send contextmenu after a primary drag ends on the right button.
  window.addEventListener(
    'pointerup',
    (e) => {
      chord = e.button === 2 && pointers.has(e.pointerId)
      release(e)
    },
    capture,
  )
  window.addEventListener(
    'contextmenu',
    (e) => {
      if (!chord || e.button !== 2) return
      chord = false
      e.preventDefault()
      e.stopPropagation()
    },
    capture,
  )
  window.addEventListener('pointercancel', release, capture)
  window.addEventListener('lostpointercapture', release, capture)
  window.addEventListener('blur', () => pointers.clear(), { signal: controller.signal })
  return () => {
    controller.abort()
    pointers.clear()
  }
}
