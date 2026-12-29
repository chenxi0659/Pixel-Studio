import { describe, expect, it } from 'vitest'
import { redactionLayers } from '../core/references'
import type { Redaction, UV } from '../model'
import { editRedaction, hitRedaction, redactionBounds, type Corner } from './redactionGeometry'

const size = { naturalWidth: 1000, naturalHeight: 1000 }
const lowerRight: Corner = { x: 1, y: 1 }
const style = { id: 'top', effect: 'solid' as const, color: '#111111', strength: 16, brushSize: 2 }
const line = [
  { x: 0.25, y: 0.5 },
  { x: 0.75, y: 0.5 },
]
const brush = (brushSize: number, points = line): Redaction => ({
  ...style,
  kind: 'brush',
  brushSize,
  points,
})

function resize(r: Redaction, delta: UV, corner = lowerRight, image = size) {
  const edit = editRedaction(r, image, delta, corner)
  if (edit?.region.kind !== 'brush' || edit.brushSize === undefined)
    throw Error('Expected brush resize')
  return { ...r, ...edit.region, brushSize: edit.brushSize }
}

describe('brush corner scaling in source pixels', () => {
  it.each([-400, -200, 50, 100, 200, 250])(
    'resizes a 2px stroke by dragging %ipx horizontally',
    (dx) => {
      const next = resize(brush(2), { x: dx / 1000, y: 0 })
      const factor = 1 + (dx * 502) / (502 ** 2 + 2 ** 2)
      expect(next.brushSize).toBe(2)
      expect(next.points[0]).toEqual(line[0])
      expect(next.points[1].x).toBeCloseTo(0.25 + 0.5 * factor, 10)
      expect(next.points[1].y).toBe(0.5)
    },
  )

  it('continues growing at 300px, stopping when the last centre reaches the source edge', () => {
    const r = brush(300)
    const next = resize(r, { x: 0.1, y: 0 })
    expect(next.brushSize).toBe(300)
    expect(next.points[0]).toEqual(line[0])
    expect(next.points[1].x).toBeCloseTo(0.75 + (0.5 * 100 * 800) / (800 ** 2 + 300 ** 2), 10)
    const limit = resize(r, { x: 2, y: 0 })
    expect(limit.points[1].x).toBe(1)
    expect(editRedaction(limit, size, { x: 0.1, y: 0 }, lowerRight)).toBeUndefined()
  })

  it('keeps the opposite corner fixed after rounding the nib and scales both axes uniformly', () => {
    const image = { naturalWidth: 1000, naturalHeight: 500 }
    const r = brush(300, [
      { x: 0.2, y: 0.3 },
      { x: 0.4, y: 0.65 },
      { x: 0.8, y: 0.5 },
    ])
    const next = resize(r, { x: 0.123, y: -0.089 }, { x: 0, y: 1 }, image)
    const before = redactionBounds(r, image)
    const after = redactionBounds(next, image)
    expect(after.x + after.width).toBeCloseTo(before.x + before.width, 10)
    expect(after.y).toBeCloseTo(before.y, 10)
    const [a, b, c] = next.points
    const factor = 1 - (123 * 900 + 44.5 * 475) / (900 ** 2 + 475 ** 2)
    expect(next.brushSize).toBe(Math.round(300 * factor))
    expect(c.x - a.x).toBeCloseTo(0.6 * factor, 10)
    expect(b.y - a.y).toBeCloseTo(0.35 * factor, 10)
  })

  it('allows a line on the bottom edge to grow horizontally without moving off the image', () => {
    const r = brush(40, [
      { x: 0.2, y: 1 },
      { x: 0.5, y: 1 },
    ])
    const next = resize(r, { x: 1, y: 0 })
    expect(next.brushSize).toBe(40)
    expect(next.points).toEqual([
      { x: 0.2, y: 1 },
      { x: 1, y: 1 },
    ])
  })

  it('holds an overhanging fixed corner and never reverses a stroke dragged past it', () => {
    const r = brush(300, [
      { x: 0, y: 0.5 },
      { x: 0.25, y: 0.5 },
      { x: 0.75, y: 0.5 },
    ])
    const next = resize(r, { x: -2, y: 0 })
    const before = redactionBounds(r, size)
    const after = redactionBounds(next, size)
    expect(after.x).toBeCloseTo(before.x, 10)
    expect(after.y).toBeCloseTo(before.y, 10)
    const [a, b, c] = next.points
    expect(a.x).toBe(0)
    expect(c.x).toBeCloseTo(0.001, 10)
    expect(b.x).toBeCloseTo(c.x / 3, 10)
  })

  it('scales a dot by diameter alone, with no edits past the diameter limits', () => {
    const dot = [{ x: 0.4, y: 0.5 }]
    const delta = { x: -0.02, y: -0.02 }
    const upperLeft: Corner = { x: 0, y: 0 }
    const next = resize(brush(40, dot), delta, upperLeft)
    expect(next.brushSize).toBe(60)
    expect(next.points).toEqual([{ x: 0.39, y: 0.49 }])
    expect(editRedaction(brush(2, dot), size, delta, lowerRight)).toBeUndefined()
    expect(editRedaction(brush(300, dot), size, delta, upperLeft)).toBeUndefined()
  })

  it.each<Corner>([
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ])('preserves the opposite corner near the short edge ($x, $y)', (corner) => {
    const image = { naturalWidth: 800, naturalHeight: 200 }
    const r = brush(80, [
      { x: 0.1, y: 0.025 },
      { x: 0.9, y: 0.975 },
    ])
    const next = resize(r, { x: corner.x ? -1 : 1, y: corner.y ? -1 : 1 }, corner, image)
    // Five pixels of room for the centre of the fixed end on the short axis.
    expect(next.brushSize).toBe(70)
    const before = redactionBounds(r, image)
    const after = redactionBounds(next, image)
    expect(after.x + (1 - corner.x) * after.width).toBeCloseTo(
      before.x + (1 - corner.x) * before.width,
      10,
    )
    expect(after.y + (1 - corner.y) * after.height).toBeCloseTo(
      before.y + (1 - corner.y) * before.height,
      10,
    )
    expect(next.points[1].x - next.points[0].x).toBeCloseTo(1 / 800, 10)
  })
})

describe('hit testing the rendered redaction footprint', () => {
  const image = { naturalWidth: 100, naturalHeight: 100 }
  const bottom: Redaction = {
    ...style,
    id: 'bottom',
    kind: 'rect',
    rect: { x: 0, y: 0, width: 1, height: 1 },
  }
  const tiny: Redaction = {
    ...style,
    kind: 'rect',
    rect: { x: 0.405, y: 0.505, width: 0.003, height: 0.003 },
  }
  const dot = brush(2, [{ x: 0.4, y: 0.5 }])
  function hit(redactions: Redaction[], p: UV, mode: 'edit' | 'context' = 'edit') {
    const children = redactionLayers({
      id: 'photo',
      assetId: 'asset',
      name: 'photo',
      x: 50,
      y: 50,
      width: 100,
      height: 100,
      rotation: 0,
      opacity: 1,
      visible: true,
      redactions,
    })
    return hitRedaction(children, p, image, mode)?.value.id
  }

  it.each([
    { shape: 'outward-rounded rectangle', top: tiny, p: { x: 0.402, y: 0.503 } },
    { shape: 'solid dot', top: dot, p: { x: 0.415, y: 0.5 } },
    { shape: 'solid segment', top: brush(2), p: { x: 0.5, y: 0.515 } },
  ])('respects the $shape, including locked and hidden children', ({ top, p }) => {
    expect(hit([bottom, top], p)).toBe('top')
    expect(hit([bottom, { ...top, layerState: { locked: true } }], p)).toBeUndefined()
    expect(hit([bottom, { ...top, layerState: { locked: true } }], p, 'context')).toBe('top')
    expect(hit([bottom, { ...top, layerState: { hidden: true } }], p, 'context')).toBe('bottom')
    expect(hit([bottom, { ...top, layerState: { hidden: true } }], p)).toBe('bottom')
  })

  it('uses pixel-aligned rectangle bounds and expands only solid brushes', () => {
    expect(redactionBounds(tiny, image)).toEqual({ x: 0.4, y: 0.5, width: 0.01, height: 0.01 })
    expect(redactionBounds(dot, image).width).toBe(0.04)
    expect(hit([bottom, tiny], { x: 0.411, y: 0.505 })).toBe('bottom')
    expect(hit([bottom, dot], { x: 0.416, y: 0.516 })).toBe('bottom')
    for (const effect of ['blur', 'pixelate'] as const) {
      const filter = { ...bottom, effect }
      const p = { x: 0.415, y: 0.5 }
      expect(hit([filter, { ...dot, effect }], p)).toBe('bottom')
      expect(hit([dot, filter], p)).toBe('top')
    }
  })
})
