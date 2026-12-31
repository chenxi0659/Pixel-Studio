import { expect, it } from 'vitest'
import { snapPicture, snapZoom } from './presetSnap'

const pane = {
  id: 'pane',
  frame: { left: 0, right: 200, top: 0, bottom: 100 },
  image: {
    id: 'a',
    name: 'a',
    assetId: 'a',
    x: 100,
    y: 50,
    width: 300,
    height: 100,
    rotation: 0,
    opacity: 1,
    visible: true,
  },
}
it('snaps corresponding rotated edges in CSS pixels, never to an opposite edge', () => {
  const rotated = { ...pane, image: { ...pane.image, rotation: 90 } }
  expect(snapPicture(rotated, { x: 48, y: 102 }, 2)).toEqual({
    delta: { x: 50, y: 100 },
    guides: { x: 200, y: 0 },
  })
  expect(snapPicture(pane, { x: 2.5, y: -2 }, 2).delta).toEqual({ x: 2.5, y: 0 })
  expect(snapPicture(pane, { x: 249, y: 12 }, 1).delta.x).toBe(249)
})
it('preserves untouched offsets and lets tiny wheel ticks leave an exact fit', () => {
  const offset = { ...pane, image: { ...pane.image, y: 51 } }
  expect(snapPicture(offset, { x: 49, y: 0 }, 1).delta).toEqual({ x: 50, y: 0 })
  expect(snapZoom(pane, { x: 100, y: 50 }, 1.001, { x: 0, y: 0 }, 1).factor).toBe(1.001)
})
it('snaps about the latest wheel anchor and preserves the original transform', () => {
  const small = { ...pane, image: { ...pane.image, width: 160, height: 80 } }
  const zoom = snapZoom(small, { x: 100, y: 50 }, 1.24, { x: 0, y: 0 }, 1)
  expect(zoom.factor).toBeCloseTo(1.25)
  expect(zoom.guides).toEqual({ x: 0, y: 0 })
  const off = snapZoom(small, { x: 100, y: 50 }, 1.24, { x: 1, y: 0 }, 1, { x: 80, y: 50 })
  expect(off.delta.x).toBeCloseTo(1 + (1 + 20) * (off.factor / 1.24 - 1))
})
