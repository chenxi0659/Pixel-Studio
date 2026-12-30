import { expect, it } from 'vitest'
import { dragRegion } from '../src/export/regionGesture'

const board = { width: 100, height: 80 }
const region = Object.freeze({ x: 20, y: 15, width: 40, height: 30 })
const start = { x: 21.4, y: 14.6 }
const end = { x: 26.8, y: 11.2 }

it('rounds new edges independently and allows either direction on each axis', () => {
  const expected = { x: 21, y: 11, width: 6, height: 4 }
  expect(dragRegion(board, region, 'new', start, end)).toEqual(expected)
  expect(dragRegion(board, region, 'new', end, start)).toEqual(expected)
  const a = { x: start.x, y: end.y }
  const b = { x: end.x, y: start.y }
  expect(dragRegion(board, region, 'new', a, b)).toEqual(expected)
  expect(dragRegion(board, region, 'new', b, a)).toEqual(expected)
})

it('clips a new region to the board and keeps at least one pixel at either limit', () => {
  const corner = { x: board.width, y: board.height }
  const outside = { x: -10, y: -20 }
  expect(dragRegion(board, region, 'new', corner, outside)).toEqual({ x: 0, y: 0, ...board })
  expect(dragRegion(board, region, 'new', corner, { x: 99.8, y: 79.7 })).toEqual({
    x: 99,
    y: 79,
    width: 1,
    height: 1,
  })
  expect(dragRegion(board, region, 'new', { x: 0, y: 0 }, outside)).toEqual({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  })
})

it.each([
  ['move', 25, 12, 40, 30],
  ['n', 20, 12, 40, 33],
  ['ne', 20, 12, 45, 33],
  ['e', 20, 15, 45, 30],
  ['se', 20, 15, 45, 27],
  ['s', 20, 15, 40, 27],
  ['sw', 25, 15, 35, 27],
  ['w', 25, 15, 35, 30],
  ['nw', 25, 12, 35, 33],
] as const)('applies the rounded displacement to %s only', (handle, x, y, width, height) => {
  expect(dragRegion(board, region, handle, start, end)).toEqual({ x, y, width, height })
  expect(dragRegion(board, region, handle, start, { x: 21.6, y: 14.4 })).toEqual(region)
})

it('rounds fractional travel in both directions before moving the edges', () => {
  const from = { x: 20.75, y: 15.25 }
  const to = { x: 21.25, y: 14.6 }
  expect(dragRegion(board, region, 'nw', from, to)).toEqual({ x: 21, y: 14, width: 39, height: 31 })
  expect(dragRegion(board, region, 'move', from, to)).toEqual({ ...region, x: 21, y: 14 })
})

it.each([
  ['move', -200, 200, 0, 50, 40, 30],
  ['move', 200, -200, 60, 0, 40, 30],
  ['nw', -200, -200, 0, 0, 60, 45],
  ['se', 200, 200, 20, 15, 80, 65],
  ['nw', 200, 200, 59, 44, 1, 1],
  ['se', -200, -200, 20, 15, 1, 1],
  ['ne', 200, 200, 20, 44, 80, 1],
  ['sw', 200, 200, 59, 15, 1, 65],
] as const)('limits %s at (%i, %i) without flipping', (handle, ex, ey, x, y, width, height) => {
  const point = { x: ex, y: ey }
  expect(dragRegion(board, region, handle, start, point)).toEqual({ x, y, width, height })
})

it('preserves the only pixel on a 1×1 board for every gesture', () => {
  const pixel = { x: 0, y: 0, width: 1, height: 1 }
  const handles = ['new', 'move', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
  for (const handle of handles) {
    expect(dragRegion(pixel, pixel, handle, { x: 0.5, y: 0.5 }, end)).toEqual(pixel)
  }
})

it('ignores a non-finite pointer sample', () => {
  expect(dragRegion(board, region, 'new', start, { x: NaN, y: 40 })).toEqual(region)
  expect(dragRegion(board, region, 'move', { x: 10, y: Infinity }, end)).toEqual(region)
})
