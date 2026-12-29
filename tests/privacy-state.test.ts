import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { useEditor } from '../src/core/store'
import { redactionKey } from '../src/core/references'
import type { Layer, Region } from '../src/model'
const state = useEditor.getState
const layer: Layer = {
  id: 'a',
  assetId: imageAssetId,
  name: 'Image',
  x: 50,
  y: 50,
  width: 100,
  height: 100,
  rotation: 0,
  opacity: 1,
  visible: true,
}
const box: Region = { kind: 'rect', rect: { x: 0.1, y: 0.2, width: 0.4, height: 0.5 } }
beforeEach(() => {
  state().reset()
  state().add([layer])
})
it('protects child identity and locks against generic single or batch replacements', () => {
  const e = state()
  e.add([{ ...layer, id: 'b' }])
  e.select('a')
  e.beginPrivacy()
  e.addRedaction(box)
  const id = redactionKey('a', state().privacy!.activeId!)
  e.toggle(id)
  expect(state().selectedIds).toEqual([id])
  e.toggle(id)
  expect(state().selectedIds).toEqual([])
  e.select(id)
  expect(e.patchRedaction(id, { locked: true })).toBe(true)
  e.patch('b', { x: 3 })
  e.undo()
  const before = state()
  const patch: Partial<Layer> = { redactions: [] }
  expect(e.patch('a', patch)).toBe(false)
  expect(e.patchMany({ a: patch, b: { x: 9 } })).toBe(false)
  const swap: Record<string, Partial<Layer>> = { a: { id: 'b' }, b: { id: 'a' } }
  expect(e.patchMany(swap)).toBe(false)
  const replace: Partial<Layer> = { assetId: imageAssetId, x: 11 }
  expect(e.patch('a', replace)).toBe(false)
  expect(state()).toBe(before)
  e.redo()
  expect(state().project.layers[1].x).toBe(3)
  expect(state().selectedId).toBe(id)
})
it('redaction settings and brush samples are isolated from document history', () => {
  const e = state(),
    base = e.project
  e.beginPrivacy()
  e.configurePrivacy({ kind: 'brush', effect: 'pixelate', strength: 30 })
  expect(state().project).toBe(base)
  const points = [
    { x: 0.1, y: 0.9 },
    { x: 0.3, y: 0.7 },
  ]
  e.addRedaction({ kind: 'brush', points })
  points[0].x = 0.8
  const entry = state().project.layers[0].redactions![0]
  expect(entry).toMatchObject({
    kind: 'brush',
    points: [
      { x: 0.1, y: 0.9 },
      { x: 0.3, y: 0.7 },
    ],
    strength: 30,
  })
  e.undo()
  expect(state().project).toBe(base)
  expect(state().privacy?.activeId).toBe(null)
  e.redo()
  e.selectRedaction(entry.id)
  e.configurePrivacy({ strength: 11 })
  expect(state().project.layers[0].redactions![0].strength).toBe(11)
  e.undo()
  expect(state().privacy?.strength).toBe(30)
  e.removeRedaction(entry.id)
  expect(state().project.layers[0].redactions).toEqual([])
  expect(state().canRedo).toBe(false)
})
it('guards hidden, locked, cropping and multiple selections', () => {
  const e = state()
  e.patch('a', { locked: true })
  e.beginPrivacy()
  expect(state().privacy).toBeNull()
  e.patch('a', { locked: false, visible: false })
  e.beginPrivacy()
  expect(state().privacy).toBeNull()
  e.patch('a', { visible: true })
  e.beginCrop()
  e.beginPrivacy()
  expect(state().privacy).toBeNull()
  e.cancelCrop()
  e.beginPrivacy()
  e.addRedaction(box)
  e.duplicate('a')
  expect(state().privacy).toBeNull()
  e.selectMany(state().project.layers.map((l) => l.id))
  e.beginPrivacy()
  expect(state().privacy).toBeNull()
})
it('rejects invalid geometry and transparent colors and resets sessions', () => {
  const e = state()
  e.beginPrivacy()
  e.configurePrivacy({ color: '#12345600' })
  e.addRedaction({ kind: 'brush', points: [{ x: NaN, y: 0 }] })
  e.addRedaction({ kind: 'rect', rect: { x: 1, y: 0, width: 0.5, height: 0.2 } })
  expect(state().project).toBe(e.project)
  e.addRedaction(box)
  expect(state().project.layers[0].redactions![0].color).toBe('#111111')
  e.reset()
  expect(state().privacy).toBeNull()
})
