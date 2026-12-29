import { expect, it } from 'vitest'
import { dragFrame, frameBounds, validateSlots } from '../src/core/presetFrames'
import type { PresetFrame, PresetHandle, PresetSlot, UV } from '../src/model'

function frame(left: number, top: number, right: number, bottom: number): PresetFrame {
  return { left, top, right, bottom }
}

function slot(id: string, bounds: PresetFrame): PresetSlot {
  return Object.freeze({ id, frame: Object.freeze(bounds) })
}

const a = slot('a', frame(0, 0, 10, 10))
const distant = slot('b', frame(-50, -50, -40, -40))

function checkDrag(
  slots: readonly PresetSlot[],
  handle: PresetHandle,
  delta: UV,
  expected: PresetFrame,
) {
  const result = dragFrame(Object.freeze(slots), 'a', handle, delta)
  for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
    expect(result[edge], edge).toBeCloseTo(expected[edge], 7)
  }
  const next = slot('a', result)
  validateSlots(slots.map((s) => (s.id === 'a' ? next : s)))
  return next
}

it('accepts 2–100 distinct slots, including touching unit frames at the coordinate limits', () => {
  const row = Array.from({ length: 101 }, (_, i) => slot(String(i), frame(i, 0, i + 1, 1)))
  validateSlots(row.slice(0, 100))
  validateSlots([slot('l', frame(-1e9, -1e9, 0, 0)), slot('r', frame(0, 0, 1e9, 1e9))])
  for (const invalid of [
    [],
    [a],
    row,
    [a, slot('a', distant.frame)],
    [a, slot(' \t', distant.frame)],
  ]) {
    expect(() => validateSlots(invalid)).toThrow()
  }
})

it('rejects invalid edges, subpixel dimensions and even tiny positive overlap', () => {
  const separate = slot('b', frame(20, 20, 21, 21))
  for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
    const sign = edge === 'left' || edge === 'top' ? -1 : 1
    for (const value of [NaN, sign * Infinity, sign * (1e9 + 1)]) {
      expect(() => validateSlots([slot('a', { ...a.frame, [edge]: value }), separate])).toThrow()
    }
  }
  for (const bad of [frame(0, 0, 0.99, 2), frame(0, 0, 2, 0.99), frame(3, 0, 0, 2)]) {
    expect(() => validateSlots([distant, slot('a', bad)])).toThrow()
  }
  expect(() => validateSlots([distant, a, slot('c', frame(10 - 1e-10, 1, 12, 2))])).toThrow()
})

it('derives the union bounds from all slots in parent coordinates', () => {
  const slots = [a, slot('b', frame(-2.5, 20, 3, 21)), slot('c', frame(11, -7, 12, 4))]
  expect(frameBounds(Object.freeze(slots))).toEqual(frame(-2.5, -7, 12, 21))
})

it('rejects unknown targets and non-finite deltas, including on an unused axis', () => {
  expect(() => dragFrame([a, distant], 'missing', 'move', { x: 1, y: 2 })).toThrow()
  for (const delta of [
    { x: Infinity, y: 1 },
    { x: 1, y: NaN },
  ]) {
    expect(() => dragFrame([a, distant], 'a', 'e', delta)).toThrow()
  }
})

it.each<[PresetHandle, PresetFrame]>([
  ['move', frame(3, -4, 13, 6)],
  ['n', frame(0, -4, 10, 10)],
  ['ne', frame(0, -4, 13, 10)],
  ['e', frame(0, 0, 13, 10)],
  ['se', frame(0, 0, 13, 6)],
  ['s', frame(0, 0, 10, 6)],
  ['sw', frame(3, 0, 10, 6)],
  ['w', frame(3, 0, 10, 10)],
  ['nw', frame(3, -4, 10, 10)],
])('drags %s from the original frame without changing either input slot', (handle, expected) => {
  checkDrag([distant, a], handle, { x: 3, y: -4 }, expected)
})

it('stops a fast diagonal move at the earliest crossing regardless of slot order', () => {
  const near = slot('near', frame(35, 20, 36, 21))
  const far = slot('far', frame(80, 39, 82, 41))
  for (const slots of [
    [a, far, near],
    [near, a, far],
  ]) {
    checkDrag(slots, 'move', { x: 1e6, y: 5e5 }, frame(25, 12.5, 35, 22.5))
  }
})

it('allows sliding, separating and grazing a corner but blocks motion into a shared edge', () => {
  const pair = [a, slot('b', frame(10, 0, 20, 10))]
  checkDrag(pair, 'move', { x: 0, y: 20 }, frame(0, 20, 10, 30))
  checkDrag(pair, 'move', { x: -5, y: 2 }, frame(-5, 2, 5, 12))
  checkDrag(pair, 'move', { x: 5, y: 2 }, a.frame)
  checkDrag([a, slot('c', frame(20, 0, 30, 10))], 'move', { x: 40, y: 40 }, frame(40, 40, 50, 50))
})

it('stops a corner resize that would overlap only mid-gesture before shrinking clear', () => {
  checkDrag([a, slot('b', frame(30, 2, 35, 4))], 'se', { x: 100, y: -30 }, frame(0, 0, 30, 4))
})

it('allows a fractional corner graze even when division rounds the two times apart', () => {
  const start = slot('a', frame(0, 25.6, 64, 100))
  const neighbour = slot('b', frame(115.2, 0, 230, 102.4))
  checkDrag([start, neighbour], 'move', { x: 160, y: 240 }, frame(160, 265.6, 224, 340))
})

it('blocks a real overlap even when entry and exit both round to half the gesture', () => {
  const start = slot('a', frame(-400000010, -4e8, -4e8, -399999990))
  const neighbour = slot('b', frame(-1e-8, -10, 10, 1e-8))
  const stopped = checkDrag(
    [start, neighbour],
    'move',
    { x: 8e8, y: 8e8 },
    frame(-10, 0, -1e-8, 10),
  )
  expect(stopped.frame.right).toBe(neighbour.frame.left)
})

it('clamps each axis at one pixel while the other continues until contact', () => {
  checkDrag([a, distant], 'nw', { x: 100, y: 20 }, frame(9, 9, 10, 10))
  checkDrag([a, slot('b', frame(0, 30, 3, 32))], 'se', { x: -100, y: 40 }, frame(0, 0, 1, 30))
})

it('keeps fractional edge contacts valid as the starting point for successive moves', () => {
  const left = slot('l', frame(-4, -1, -1.3, 2))
  const right = slot('r', frame(2.3, -1, 4, 2))
  let current = slot('a', frame(0.1, 0.1, 1.1, 1.1))
  for (let i = 0; i < 5; i++) {
    current = checkDrag([left, current, right], 'move', { x: 7.3, y: 0 }, frame(1.3, 0.1, 2.3, 1.1))
    current = checkDrag(
      [left, current, right],
      'move',
      { x: -9.7, y: 0 },
      frame(-1.3, 0.1, -0.3, 1.1),
    )
  }
})
