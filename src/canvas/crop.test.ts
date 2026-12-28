import { describe, expect, it } from 'vitest'
import { dragCrop, hitCrop } from './crop'

describe('crop hit testing in local CSS pixels', () => {
  const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }
  const tiny = { crop, width: 12, height: 12 }

  it.each([
    [-2, -2, 0],
    [2, -2, 1],
    [2, 2, 2],
    [-2, 2, 3],
  ])('picks the nearest of four overlapping corners at (%i, %i)', (left, top, handle) => {
    expect(hitCrop(tiny, { x: left, y: top }, false)).toBe(handle)
  })

  it('keeps the first corner on a tie and lets Shift force a redraw', () => {
    expect(hitCrop(tiny, { x: 0, y: 0 }, false)).toBe(0)
    expect(hitCrop(tiny, { x: 3, y: 3 }, true)).toBe(-2)
  })

  it('falls back to move or redraw at the 10 px radius', () => {
    const frame = { crop, width: 128, height: 128 }
    expect(hitCrop(frame, { x: -26, y: -25 }, false)).toBe(0)
    expect(hitCrop(frame, { x: -26, y: -24 }, false)).toBe(-1)
    expect(hitCrop(frame, { x: -38, y: -40 }, false)).toBe(-2)
    const full = { ...frame, crop: { x: 0, y: 0, width: 1, height: 1 } }
    expect(hitCrop(full, { x: 0, y: 0 }, false)).toBe(-2)
  })
})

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
