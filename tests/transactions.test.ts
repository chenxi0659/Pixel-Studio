import { beforeEach, expect, it } from 'vitest'
import { useEditor } from '../src/core/store'
import { cropFrame, fullFrame, fitRatio, whole } from '../src/core/crop'
import type { Layer } from '../src/model'
const state = useEditor.getState
function layer(id: string, x = 100): Layer {
  return {
    id,
    name: id,
    assetId: id,
    x,
    y: 200,
    width: 160,
    height: 80,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}
beforeEach(() => state().reset())
it.each([0, 35, 90, 181, 270])(
  'round trips crop and restore with flips at %s degrees',
  (rotation) => {
    for (const flipX of [true, false])
      for (const flipY of [true, false]) {
        const original = { ...layer('a'), flipX, flipY, rotation }
        const part = cropFrame(original, { x: 0.125, y: 0.25, width: 0.25, height: 0.5 })
        expect(part.width).toBe(40)
        expect(part.height).toBe(40)
        const angle = (rotation * Math.PI) / 180
        expect(part.x).toBeCloseTo(100 + (flipX ? 40 : -40) * Math.cos(angle))
        expect(part.y).toBeCloseTo(200 + (flipX ? 40 : -40) * Math.sin(angle))
        const full = fullFrame(part)
        expect(full.x).toBeCloseTo(100)
        expect(full.y).toBeCloseTo(200)
        expect(full.width).toEqual(160)
        expect(full.height).toEqual(80)
      }
  },
)
it('draft is isolated and crop is a single reversible edit', () => {
  const e = state()
  e.add([layer('a')])
  const original = state().project
  e.beginCrop()
  e.setCropRatio(1)
  expect(state().cropDraft).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 })
  e.setCropDraft({ x: 0.9, y: 0, width: 0.5, height: 1 })
  expect(state().cropDraft?.x).toBe(0.25)
  e.cancelCrop()
  expect(state().project).toBe(original)
  e.beginCrop()
  e.setCropRatio(1)
  e.applyCrop()
  expect(state().project.layers[0].width).toBe(80)
  e.undo()
  expect(state().project).toBe(original)
  e.redo()
  e.resetCrop()
  expect(state().project.layers[0]).toEqual(layer('a'))
  const ratio = fitRatio(layer('a'), whole, 9 / 16)
  expect((ratio.width * 160) / (ratio.height * 80)).toBeCloseTo(9 / 16)
})
it('group transforms, independent copies and delete respect the undo boundary', () => {
  const e = state()
  e.add([layer('a'), layer('b', 400), layer('c', 700)])
  e.selectMany(['a', 'b'])
  e.group()
  e.select('b')
  expect(state().selectedIds).toEqual(['a', 'b'])
  e.align('left')
  expect(state().project.layers.map((l) => l.x)).toEqual([80, 380, 700])
  e.duplicate('b')
  const { layers } = state().project
  expect(layers[3].groupId).toBe(layers[4].groupId)
  expect(layers[3].groupId).not.toBe(layers[0].groupId)
  e.remove(layers[3].id)
  expect(state().project.layers.length).toBe(3)
  e.undo()
  expect(state().selectedIds.length).toBe(2)
  e.ungroup()
  e.select(layers[3].id)
  expect(state().selectedIds.length).toBe(1)
})
it('aligns rotated bounds and distributes gaps, without editing locked layers', () => {
  const e = state()
  e.add([layer('a'), { ...layer('b', 300), rotation: 90 }, layer('c', 700)])
  e.selectMany(['a', 'b', 'c'])
  e.align('spaceX')
  expect(state().project.layers[1].x).toBeCloseTo(400)
  e.align('top')
  expect(state().project.layers[0].y).toBeCloseTo(160)
  e.patch('a', { locked: true })
  const snapshot = state().project
  e.remove('b')
  e.align('left')
  e.patch('a', { x: 0 })
  expect(state().project).toBe(snapshot)
  e.patch('a', { locked: false })
  e.select('c')
  e.moveTo('c', 'a', false)
  expect(state().project.layers.map((l) => l.id)).toEqual(['c', 'a', 'b'])
  e.undo()
  expect(state().project.layers[2].id).toBe('c')
})
it('does not reveal hidden content when grouping and treats group visibility and lock atomically', () => {
  const e = state()
  e.add([layer('a'), { ...layer('b'), visible: false }])
  e.selectMany(['a', 'b'])
  e.group()
  expect(state().project.layers[1].visible).toBe(false)
  expect(state().project.layers[0].groupId).toBeUndefined()
  e.patch('b', { visible: true })
  e.group()
  e.patch('a', { locked: true })
  expect(state().project.layers.every((l) => l.locked)).toBe(true)
  e.patch('b', { visible: false })
  expect(state().project.layers.every((l) => !l.visible)).toBe(true)
  e.undo()
  expect(state().project.layers.every((l) => l.visible)).toBe(true)
})
