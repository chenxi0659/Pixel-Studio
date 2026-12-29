import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { defaultAnnotation, makeAnnotation, normalizeAnnotation } from '../src/annotation'
import { retainedIds, useEditor } from '../src/core/store'

const state = useEditor.getState
const from = { x: 40, y: 20 }
const to = { x: -60, y: -20 }
const arrow = () => makeAnnotation(defaultAnnotation, from, to, false)!
beforeEach(() => state().reset())

it('reuses a gap in annotation names without duplicating a surviving label', () => {
  const e = state()
  const first = arrow()
  for (const layer of [first, arrow()]) {
    e.setTool('annotate')
    e.addAnnotation(layer)
  }
  e.remove(first.id)
  e.setTool('annotate')
  e.addAnnotation(arrow())
  expect(state().project.layers.map((layer) => layer.name)).toEqual(['箭头 2', '箭头 1'])
})

it('preserves both endpoints when drawing an arrow towards the upper left', () => {
  const layer = arrow()
  const theta = (layer.rotation * Math.PI) / 180
  for (const [direction, point] of [
    [-1, from],
    [1, to],
  ] as const) {
    expect(layer.x + ((direction * layer.width) / 2) * Math.cos(theta)).toBeCloseTo(point.x)
    expect(layer.y + ((direction * layer.width) / 2) * Math.sin(theta)).toBeCloseTo(point.y)
  }
})

it('constrains lines to the nearest 45 degrees and keeps the start fixed', () => {
  const layer = makeAnnotation({ ...defaultAnnotation, kind: 'line' }, from, to, true)!
  expect(layer.rotation).toBeCloseTo(-180)
  expect(layer.x + layer.width / 2).toBeCloseTo(from.x)
  expect(layer.y).toBeCloseTo(from.y)
})

it.each(['rect', 'ellipse'] as const)(
  'constrains reverse %s drags about the initial corner',
  (kind) => {
    const style = { ...defaultAnnotation, kind }
    expect(makeAnnotation(style, from, to, false)).toMatchObject({
      width: 100,
      height: 40,
      x: -10,
      y: 0,
    })
    expect(makeAnnotation(style, from, to, true)).toMatchObject({
      width: 100,
      height: 100,
      x: -10,
      y: -30,
    })
    expect(makeAnnotation(style, from, { ...to, y: 20 }, false)).toBeNull()
  },
)

it('rejects degenerate drags and bounds stroke settings', () => {
  expect(makeAnnotation(defaultAnnotation, from, from, false)).toBeNull()
  expect(makeAnnotation(defaultAnnotation, from, { x: NaN, y: 0 }, true)).toBeNull()
  expect(
    normalizeAnnotation({ ...defaultAnnotation, color: 'invalid', strokeWidth: Infinity }),
  ).toEqual(defaultAnnotation)
  expect(normalizeAnnotation({ ...defaultAnnotation, strokeWidth: 999 }).strokeWidth).toBe(64)
})

it('adds an independent asset-free layer in one transaction and excludes image tools', () => {
  const e = state()
  const l = arrow()
  e.setTool('annotate')
  e.configureAnnotation({ strokeWidth: 3 })
  expect(state().canUndo).toBe(false)
  e.addAnnotation(l)
  expect(state()).toMatchObject({ tool: 'select', selectedId: l.id })
  e.beginPrivacy()
  e.beginCrop()
  expect(state()).toMatchObject({ privacy: null, cropDraft: null })
  expect(retainedIds().size).toBe(0)
  e.undo()
  expect(state().project.layers).toHaveLength(0)
  expect(state().canUndo).toBe(false)
  e.redo()
  expect(state().selectedId).toBe(l.id)
  e.duplicate(l.id)
  const copy = state().project.layers[1]
  e.patch(copy.id, { annotation: { ...defaultAnnotation, strokeWidth: 40 } })
  expect(state().project.layers[0].annotation?.strokeWidth).toBe(6)
  expect(state().project.layers[1].height).toBeGreaterThan(copy.height)
  e.undo()
  expect(state().project.layers[1]).toEqual(copy)
})

it('does not allow drawing over crop, editing locked marks or committing after cancel', () => {
  const e = state()
  const l = arrow()
  e.add([{ ...l, annotation: undefined, assetId: imageAssetId }])
  e.beginCrop()
  e.setTool('annotate')
  expect(state().tool).toBe('select')
  e.cancelCrop()
  e.setTool('annotate')
  e.setTool('select')
  e.addAnnotation(arrow())
  expect(state().project.layers).toHaveLength(1)
  e.setTool('annotate')
  const mark = arrow()
  e.addAnnotation(mark)
  e.patch(mark.id, { locked: true })
  e.patch(mark.id, { annotation: { ...defaultAnnotation, color: '#ffffff' } })
  expect(state().project.layers[1].annotation).toEqual(defaultAnnotation)
})
