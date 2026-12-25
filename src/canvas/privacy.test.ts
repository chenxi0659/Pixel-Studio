import { Point, util } from 'fabric'
import { expect, it } from 'vitest'
import type { Layer } from '../model'
import { sourceToLocal, localToScene, rectBetween } from './privacy'
const layer: Layer = {
  id: '1',
  assetId: '1',
  name: 'image',
  x: 50,
  y: 30,
  width: 120,
  height: 80,
  rotation: 90,
  visible: true,
  opacity: 1,
}
it('maps an unedited source to local frame bounds', () => {
  expect(new Point(0, 0).transform(sourceToLocal(layer))).toMatchObject({ x: -60, y: -40 })
  expect(new Point(1, 1).transform(sourceToLocal(layer))).toMatchObject({ x: 60, y: 40 })
})
it('resolves source point after a rotated crop with two flips and a displaced inner image', () => {
  const l: Layer = {
    ...layer,
    crop: { x: 0.25, y: 0.1, width: 0.5, height: 0.4 },
    mask: 'ellipse',
    maskAngle: 52,
    innerZoom: 2,
    innerX: 0.1,
    innerY: -0.25,
    flipX: true,
    flipY: true,
  }
  // Original (.55,.25) maps to cropped (.6,.375), local (-12,0), scene (50,18).
  const source = new Point(50, 18)
    .transform(util.invertTransform(localToScene(l)))
    .transform(util.invertTransform(sourceToLocal(l)))
  expect(source.x).toBeCloseTo(0.55)
  expect(source.y).toBeCloseTo(0.25)
})
it('allows reverse rectangle gestures', () => {
  expect(rectBetween({ x: 0.75, y: 0.5 }, { x: 0.25, y: 0.25 })).toEqual({
    x: 0.25,
    y: 0.25,
    width: 0.5,
    height: 0.25,
  })
})
