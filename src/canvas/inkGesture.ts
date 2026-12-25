import type { UV } from '../model'

// Coalesced events are ordered from oldest to newest. The parent event may
// duplicate the last sample, while pointerup can contribute a new endpoint.
export function appendSamples(points: UV[], event: PointerEvent, toPoint: (e: PointerEvent) => UV) {
  function append(e: PointerEvent) {
    const { x, y } = toPoint(e)
    const last = points[points.length - 1]
    if (!last || x !== last.x || y !== last.y) points.push({ x, y })
  }
  for (const sample of event.getCoalescedEvents?.() ?? []) append(sample)
  append(event)
}

// A zero-span stroke axis is defined only by the brush diameter. Exposing
// a handle on that axis would shift the stroke as the width snaps back.
export function inkAxes(width: number, height: number, strokeWidth: number) {
  return { x: width > strokeWidth, y: height > strokeWidth }
}
