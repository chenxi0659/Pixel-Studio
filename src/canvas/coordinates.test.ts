import { Point, util } from 'fabric'
import { describe, it, expect } from 'vitest'
import { imageMatrix, toProject, toViewport, zoomAt } from './coordinates'

describe('viewport coordinates', () => {
  const view = { x: -30, y: 101, zoom: 0.25 }
  it('maps between project and CSS pixels including negative positions', () => {
    const p = { x: 28, y: -404 }
    expect(toViewport(p, view)).toEqual({ x: -23, y: 0 })
    expect(toProject(toViewport(p, view), view)).toEqual(p)
  })
  it('respects a sub-2% fit boundary when zooming around the cursor', () => {
    const anchor = { x: 54, y: 42 }
    const result = zoomAt(anchor, view, 0.001, 0.005)
    expect(result.zoom).toBe(0.005)
    const point = toViewport(toProject(anchor, view), result)
    expect(point.x).toBeCloseTo(anchor.x)
    expect(point.y).toBeCloseTo(anchor.y)
  })
  it.each([
    [0, 0.02],
    [1, 1],
    [2, 2],
    [30, 16],
  ])('preserves the project point under the pointer at zoom %s', (request, expected) => {
    const anchor = { x: 104.5, y: 56 }
    const result = zoomAt(anchor, view, request)
    expect(result.zoom).toBe(expected)
    const p = toViewport(toProject(anchor, view), result)
    expect(p.x).toBeCloseTo(anchor.x)
    expect(p.y).toBeCloseTo(anchor.y)
  })
})
describe('original pixels to project pixels', () => {
  const layer = {
    x: -4,
    y: 9,
    width: 20,
    height: 60,
    rotation: 90,
    id: 'a',
    assetId: 'b',
    visible: true,
    name: 'image',
    opacity: 1,
  }
  it('scales about the centre before rotating clockwise', () => {
    const m = imageMatrix(layer, 100, 120)
    expect(new Point(50, 60).transform(m)).toMatchObject({ x: -4, y: 9 })
    expect(new Point(0, 0).transform(m)).toMatchObject({ x: 26, y: -1 })
  })
  it('inverts an arbitrary rotation and anisotropic scale', () => {
    const m = imageMatrix({ ...layer, rotation: -33.5 }, 100, 120)
    const p = new Point(13, 83).transform(m).transform(util.invertTransform(m))
    expect(p.x).toBeCloseTo(13)
    expect(p.y).toBeCloseTo(83)
  })
})
