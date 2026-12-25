import { expect, it } from 'vitest'
import { appendSamples, inkAxes } from './inkGesture'

function event(x: number, y: number, samples?: PointerEvent[]) {
  return {
    clientX: x,
    clientY: y,
    getCoalescedEvents: samples ? () => samples : undefined,
  } as PointerEvent
}

it('uses ordered coalesced events including revisited points and the final release', () => {
  const scene = ({ clientX, clientY }: PointerEvent) => ({ x: (clientX - 10) / 2, y: clientY / 2 })
  const points = [{ x: 0, y: 0 }]
  appendSamples(points, event(10, 0, [event(12, 2), event(10, 0)]), scene)
  appendSamples(points, event(14, 4), scene)
  expect(points).toEqual([
    { x: 0, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 0 },
    { x: 2, y: 2 },
  ])
})

it('does not turn repeated stationary input into a segment', () => {
  const points = [{ x: 10, y: 12 }]
  appendSamples(points, event(10, 12), (e) => ({ x: e.clientX, y: e.clientY }))
  expect(points).toHaveLength(1)
})

it('only exposes sizing handles along axes with genuine path extent', () => {
  expect(inkAxes(6, 6, 6)).toEqual({ x: false, y: false })
  expect(inkAxes(70, 6, 6)).toEqual({ x: true, y: false })
  expect(inkAxes(6, 70, 6)).toEqual({ x: false, y: true })
  expect(inkAxes(70, 70, 6)).toEqual({ x: true, y: true })
})
