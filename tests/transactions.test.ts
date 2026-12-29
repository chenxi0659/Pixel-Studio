import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { useEditor } from '../src/core/store'
import { cropFrame, fullFrame, fitRatio, whole } from '../src/core/crop'
import { DEFAULT_TEXT } from '../src/text'
import type { Layer } from '../src/model'
const state = useEditor.getState
function layer(id: string, x = 100): Layer {
  return {
    id,
    name: id,
    assetId: imageAssetId,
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

it.each(['text', 'high'])(
  '1F removing %s targets the entire inline group and keeps the next candidate primary',
  (id) => {
    const e = state()
    e.add([
      layer('base'),
      { ...layer('text'), assetId: undefined, text: DEFAULT_TEXT, groupId: 'removed' },
      { ...layer('near'), groupId: 'next' },
      { ...layer('high'), groupId: 'removed' },
      { ...layer('above'), groupId: 'next' },
    ])
    e.requestTextEdit('text')
    e.remove('base')
    expect(state().selectedIds).toEqual(['text'])
    e.remove(id)
    expect(state().project.layers.map((l) => l.id)).toEqual(['near', 'above'])
    expect(state()).toMatchObject({ selectedIds: ['above', 'near'], selectedId: 'near' })
    e.undo()
    expect(state().selectedIds).toEqual(['text'])
    e.redo()
    expect(state()).toMatchObject({ selectedIds: ['above', 'near'], selectedId: 'near' })
  },
)

it.each([{ locked: true }, { visible: false }])(
  '1F skips a layer and any group containing a member with %o',
  (flag) => {
    const e = state()
    e.add([
      layer('base'),
      { ...layer('member'), groupId: 'mixed' },
      { ...layer('blocked'), ...flag },
      layer('target'),
      { ...layer('above'), groupId: 'mixed', ...flag },
    ])
    e.select('target')
    e.remove('target')
    expect(state().selectedIds).toEqual(['base'])
  },
)

it('1F allows explicit deletion of a hidden layer', () => {
  const e = state()
  e.add([layer('bottom'), { ...layer('hidden'), visible: false }, layer('above')])
  e.select('hidden')
  e.remove('hidden')
  expect(state().project.layers.map((l) => l.id)).toEqual(['bottom', 'above'])
  expect(state().selectedIds).toEqual(['bottom'])
})

it('1F clears selection at the bottom even when there are layers above', () => {
  const e = state()
  e.add([layer('bottom'), layer('above')])
  e.select('bottom')
  e.remove('bottom')
  expect(state()).toMatchObject({ selectedIds: [], selectedId: null })
})

it('1F preserves an unrelated selection in order, including an empty selection', () => {
  const e = state()
  e.add([layer('a'), layer('b'), layer('c'), layer('d')])
  e.selectMany(['c', 'a'])
  e.remove('d')
  expect(state()).toMatchObject({ selectedIds: ['c', 'a'], selectedId: 'a' })
  e.select(null)
  e.remove('b')
  expect(state().project.layers.map((l) => l.id)).toEqual(['a', 'c'])
  expect(state()).toMatchObject({ selectedIds: [], selectedId: null })
})
