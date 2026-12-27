import { expect, it } from 'vitest'
import { decorationBufferBounds } from './decorationRender'

const canvas = { width: 200, height: 100 }
const frame = { width: 20, height: 10 }
const matrix = { a: 1, b: 0, c: 0, d: 1, e: 50, f: 40 }

it('bounds the buffer to the transformed frame with one antialiasing pixel', () => {
  expect(decorationBufferBounds(canvas, frame, matrix)).toEqual({
    left: 39,
    top: 34,
    width: 22,
    height: 12,
  })
})

it('rotates the frame and shadow offset in device space before clipping', () => {
  const rotation = { a: 0, b: 2, c: -2, d: 0, e: 190, f: 50 }
  const shadow = { x: 5, y: -8, sigma: 2 }
  expect(decorationBufferBounds(canvas, frame, rotation, shadow)).toEqual({
    left: 179,
    top: 29,
    width: 21,
    height: 58,
  })
})

it('retains a visible shadow tail after the frame moves past the target edge', () => {
  const outside = { ...matrix, e: -14 }
  expect(decorationBufferBounds(canvas, frame, outside).width).toBeLessThanOrEqual(0)
  expect(decorationBufferBounds(canvas, frame, outside, { x: 0, y: 0, sigma: 3 })).toEqual({
    left: 0,
    top: 25,
    width: 6,
    height: 30,
  })
})
