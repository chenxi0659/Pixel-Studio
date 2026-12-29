import { expect, it } from 'vitest'
import { textClickPoint } from './textPlacement'

const bounds = { left: 10.5, top: 40, width: 500, height: 300 }
const view = { x: 100, y: -20, zoom: 0.8 }

function event(clientX: number, clientY: number, samples?: PointerEvent[]) {
  return {
    clientX,
    clientY,
    getCoalescedEvents: samples ? () => samples : undefined,
  } as PointerEvent
}

it('places at the release point in project pixels, even beyond the artboard', () => {
  const point = textClickPoint(event(81, 55), event(85, 55), bounds, view)
  expect(point).toEqual({ x: -31.875, y: 43.75 })
})

it('rejects a drag at release or within coalesced samples even if it returns', () => {
  const start = event(91, 100)
  const moved = event(94, 103)
  expect(textClickPoint(start, moved, bounds, view)).toBeNull()
  expect(textClickPoint(start, event(91, 100, [moved, start]), bounds, view)).toBeNull()
})

it('rejects captured releases just outside the visible canvas despite tiny movement', () => {
  expect(textClickPoint(event(11, 50), event(10, 50), bounds, view)).toBeNull()
  expect(textClickPoint(event(509, 50), event(510.5, 50), bounds, view)).toBeNull()
  expect(textClickPoint(event(80, 339), event(80, 340), bounds, view)).toBeNull()
})
