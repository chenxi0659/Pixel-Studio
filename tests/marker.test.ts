import { beforeEach, expect, it } from 'vitest'
import { useEditor, retainedIds } from '../src/core/store'
import { defaultMarker, makeMarker, markerTextColor, nextMarkerNumber } from '../src/marker'

const state = useEditor.getState
const point = { x: 22.5, y: -31 }
function numbers() {
  return state().project.layers.map((l) => l.marker?.number)
}
beforeEach(() => state().reset())

it('numbers from the actual project including hidden and locked markers', () => {
  const e = state()
  e.setTool('marker')
  for (let i = 0; i < 3; i++) e.placeMarker(point)
  const [, second, third] = state().project.layers
  e.remove(second.id)
  e.patch(third.id, { visible: false, locked: true })
  e.setTool('marker')
  e.placeMarker(point)
  expect(numbers()).toEqual([1, 3, 4])
  expect(state().selectedIds).toEqual([])
  expect(retainedIds().size).toBe(0)
})

it('replays placement and replaces the redo branch without skipping an index', () => {
  const e = state()
  e.setTool('marker')
  e.configureMarker({ diameter: 110, color: '#123456' })
  expect(state().canUndo).toBe(false)
  e.placeMarker(point)
  expect(state().project.layers[0]).toMatchObject({
    ...point,
    width: 110,
    height: 110,
    marker: { color: '#123456', number: 1 },
  })
  e.placeMarker(point)
  e.undo()
  expect(state().tool).toBe('marker')
  expect(numbers()).toEqual([1])
  e.redo()
  expect(numbers()).toEqual([1, 2])
  e.undo()
  e.placeMarker({ x: 70, y: 30 })
  expect(numbers()).toEqual([1, 2])
  expect(state().canRedo).toBe(false)
  e.setTool('select')
  e.placeMarker(point)
  expect(numbers()).toHaveLength(2)
})

it('retains manual names and lets copies change independently', () => {
  const e = state()
  const layer = makeMarker(defaultMarker, 1, point)
  e.add([layer])
  e.patch(layer.id, { marker: { number: 25, color: '#ffffff' } })
  expect(state().project.layers[0].name).toBe('序号 25')
  e.patch(layer.id, { name: '示例' })
  e.duplicate(layer.id)
  expect(numbers()).toEqual([25, 25])
  e.patch(layer.id, { marker: { number: 50, color: '#000000' } })
  expect(state().project.layers[0].name).toBe('示例')
  expect(numbers()).toEqual([50, 25])
  e.undo()
  expect(numbers()).toEqual([25, 25])
})

it('rejects invalid styles, noninteger numbers and off-mode or invalid coordinates', () => {
  const e = state()
  e.placeMarker(point)
  e.setTool('marker')
  e.placeMarker({ x: NaN, y: 0 })
  e.configureMarker({ color: 'red' })
  expect(state().markerStyle).toEqual(defaultMarker)
  expect(numbers()).toEqual([])
  e.placeMarker(point)
  const l = state().project.layers[0]
  for (const number of [0, 1.5, 10000, NaN]) e.patch(l.id, { marker: { number, color: '#112233' } })
  e.patch(l.id, { marker: { number: 2, color: 'invalid' } })
  e.patch(l.id, { marker: { ...l.marker! } })
  e.undo()
  expect(numbers()).toEqual([])
})

it('clamps dimensions uniformly, respects locks and excludes image-only tools', () => {
  const e = state()
  const l = makeMarker(defaultMarker, 1, point)
  e.add([l])
  e.beginCrop()
  e.beginPrivacy()
  expect(state()).toMatchObject({ cropDraft: null, privacy: null })
  e.patch(l.id, { height: 2 })
  expect(state().project.layers[0]).toMatchObject({ width: 16, height: 16 })
  e.patch(l.id, { width: 600, height: 90 })
  expect(state().project.layers[0]).toMatchObject({ width: 512, height: 512 })
  e.patch(l.id, { locked: true })
  e.patch(l.id, { marker: { number: 2, color: '#123456' } })
  expect(numbers()).toEqual([1])
})

it('wraps at 9999 to the first vacancy and detects a full sequence', () => {
  const sample = makeMarker(defaultMarker, 1, point)
  const layers = Array.from({ length: 9999 }, (_, i) => ({
    ...sample,
    marker: { number: i + 1, color: '#000000' },
  }))
  expect(nextMarkerNumber(layers)).toBe(0)
  layers.splice(18, 1)
  expect(nextMarkerNumber(layers)).toBe(19)
})

it('chooses contrasting labels on saturated and neutral backgrounds', () => {
  for (const c of ['#000000', '#0000ff', '#757575']) expect(markerTextColor(c)).toBe('#ffffff')
  for (const c of ['#ffffff', '#ff453a', '#00ff00', '#777777'])
    expect(markerTextColor(c)).toBe('#000000')
})
