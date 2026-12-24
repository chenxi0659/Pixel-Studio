import { describe, expect, it } from 'vitest'
import { dragCrop } from './crop'

describe('normalized crop gestures', () => {
  const box = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }
  const center = { x: 0.5, y: 0.5 }
  it('keeps a moving window inside the original bounds', () => {
    expect(dragCrop(box, center, { x: 0, y: 1 }, -1, null)).toEqual({ ...box, x: 0, y: 0.5 })
  })
  it('locks the opposite corner for free resize', () => {
    expect(dragCrop(box, center, { x: 0, y: 0 }, 0, null)).toEqual({
      x: 0,
      y: 0,
      width: 0.75,
      height: 0.75,
    })
  })
  it('uses the normalized ratio and clamps to available space', () => {
    expect(dragCrop(box, center, { x: 1, y: 1 }, 2, 0.5)).toEqual({
      ...box,
      width: 0.375,
      height: 0.75,
    })
  })
  it('accepts reverse-direction creation', () => {
    expect(dragCrop(box, center, { x: 0.25, y: 0.25 }, -2, null)).toEqual({
      ...box,
      width: 0.25,
      height: 0.25,
    })
  })
})
