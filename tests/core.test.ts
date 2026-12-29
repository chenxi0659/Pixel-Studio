import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { useEditor, setViewportSize, retainedIds, checkSize } from '../src/core/store'
import type { Layer } from '../src/model'
const state = useEditor.getState
const item: Layer = {
  assetId: imageAssetId,
  id: 'a',
  name: 'A',
  width: 80,
  height: 40,
  x: 50,
  y: 60,
  opacity: 1,
  visible: true,
  rotation: 0,
}
beforeEach(() => state().reset())
it('transacts a batch, preserves original references, restores transforms and forks', () => {
  const e = state()
  e.add([item, { ...item, id: 'b' }])
  e.patch('a', { x: 200, y: -30 })
  e.patch('a', { rotation: 76 })
  e.patch('a', { width: 250, height: 290 })
  const end = state().project
  expect(end.layers[1]).toBe(state().project.layers[1])
  for (let i = 0; i < 3; i++) e.undo()
  expect(state().project.layers[0]).toEqual(item)
  e.undo()
  expect(state().project.layers).toEqual([])
  expect(state().dirty).toBe(false)
  expect(retainedIds()).toContain(imageAssetId)
  for (let i = 0; i < 4; i++) e.redo()
  expect(state().project).toBe(end)
  e.undo()
  e.patch('a', { x: 99 })
  expect(state().canRedo).toBe(false)
})
it('caps history and releases unreachable images', () => {
  const e = state()
  e.add([item])
  e.remove('a')
  for (let i = 0; i < 80; i++) e.resize(100 + i, 123)
  expect(retainedIds().size).toBe(0)
  for (let i = 0; i < 80; i++) e.undo()
  expect(state().canUndo).toBe(false)
})
it('keeps the document stable across zoom and resize', () => {
  setViewportSize(950, 700)
  state().resize(3840, 2160)
  state().add([item])
  const { project, zoomTo } = state()
  for (const zoom of [0.25, 1, 2]) {
    zoomTo(zoom)
    expect(state().project).toBe(project)
    expect(state().view.x + 1920 * zoom).toBeCloseTo(475)
  }
})
it('rejects invalid canvas allocations', () => {
  for (const [w, h] of [
    [0, 1],
    [1, 1.2],
    [NaN, 23],
    [8192, 8192],
    [8193, 1],
  ])
    expect(() => checkSize(w, h)).toThrow()
  expect(() => checkSize(7680, 4320)).not.toThrow()
})
it('refits when undo crosses a resize and otherwise preserves manual pan', () => {
  setViewportSize(1050, 840)
  const e = state()
  e.resize(7680, 4320)
  const fit = state().view
  e.resize(1920, 1080)
  e.undo()
  expect(state().view).toEqual(fit)
  e.add([item])
  const pan = { zoom: 2, x: 356, y: 123 }
  e.setView(pan)
  e.undo()
  expect(state().view).toEqual(pan)
})
