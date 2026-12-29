import { beforeEach, expect, it } from 'vitest'
import { defaultAnnotation, makeAnnotation } from '../src/annotation'
import { makeInk } from '../src/ink'
import { useEditor, retainedIds } from '../src/core/store'

const state = useEditor.getState
const pen = { ...defaultAnnotation, kind: 'pen' as const }
const a = { x: -20, y: 40 }
const b = { x: 70, y: 40 }
beforeEach(() => state().reset())

it('rejects empty, malformed and non-ink input without falling back to rectangles', () => {
  expect(makeInk(pen, [])).toBeNull()
  expect(makeInk(pen, [a, { x: Infinity, y: 0 }])).toBeNull()
  expect(makeInk(defaultAnnotation, [a, b])).toBeNull()
  expect(makeAnnotation(pen, a, b, true)).toBeNull()
})

it('collapses repeated clicks into a dot and retains its centre when editing diameter', () => {
  const l = makeInk(pen, [a, a, a])!
  expect(l).toMatchObject({ ...a, width: 6, height: 6, opacity: 1, ink: [{ x: 0.5, y: 0.5 }] })
  state().add([l])
  state().patch(l.id, { annotation: { ...pen, strokeWidth: 16 } })
  expect(state().project.layers[0]).toMatchObject({ ...a, width: 16, height: 16 })
})

it('reconstructs the project positions of irregularly spaced samples without aliasing input', () => {
  const samples = [
    { x: 70, y: -14.5 },
    { x: -20, y: 5 },
    { x: 21, y: 40 },
  ]
  const l = makeInk(pen, samples)!
  for (const [i, p] of l.ink!.entries()) {
    expect(l.x + (p.x - 0.5) * (l.width - 6)).toBeCloseTo(samples[i].x)
    expect(l.y + (p.y - 0.5) * (l.height - 6)).toBeCloseTo(samples[i].y)
  }
  samples[0].x = 0
  expect(l.ink![0].x).toBe(1)
})

it('keeps the horizontal centreline fixed when changing pen width or resizing', () => {
  const l = makeInk(pen, [b, a])!
  const e = state()
  e.add([l])
  e.patch(l.id, { annotation: { ...pen, strokeWidth: 24 } })
  expect(state().project.layers[0]).toMatchObject({ width: 114, height: 24, x: 25, y: 40 })
  e.patch(l.id, { width: 250, height: 400 })
  expect(state().project.layers[0]).toMatchObject({ width: 250, height: 24 })
  e.undo()
  e.undo()
  expect(state().project.layers[0]).toEqual(l)
})

it('keeps continuous drawing across undo and redo without allocating image assets', () => {
  const e = state()
  e.configureAnnotation({ kind: 'highlighter' })
  e.setTool('annotate')
  const style = state().annotationStyle
  expect(style).toMatchObject({ color: '#ffda32', strokeWidth: 24 })
  const first = makeInk(style, [a, b])!
  expect(first.opacity).toBe(0.4)
  e.addAnnotation(first)
  e.addAnnotation(makeInk(style, [b])!)
  expect(state().project.layers).toHaveLength(2)
  e.undo()
  expect(state()).toMatchObject({ tool: 'annotate', selectedId: null, canRedo: true })
  expect(state().project.layers.map((l) => l.id)).toEqual([first.id])
  e.redo()
  expect(state().tool).toBe('annotate')
  expect(retainedIds().size).toBe(0)
  e.select(first.id)
  expect(state().tool).toBe('select')
  e.beginCrop()
  e.beginPrivacy()
  expect(state()).toMatchObject({ privacy: null, cropDraft: null })
})

it('drawing after undo invalidates redo and styles do not add history', () => {
  const e = state()
  e.configureAnnotation({ kind: 'pen' })
  e.setTool('annotate')
  e.addAnnotation(makeInk(pen, [a])!)
  e.undo()
  e.configureAnnotation({ strokeWidth: 14 })
  expect(state()).toMatchObject({ canUndo: false, canRedo: true })
  e.addAnnotation(makeInk(state().annotationStyle, [b])!)
  expect(state().canRedo).toBe(false)
  expect(state().project.layers[0].width).toBe(14)
  e.configureAnnotation({ kind: 'arrow' })
  expect(state().annotationStyle).toEqual(defaultAnnotation)
})

it('keeps brush preferences out of project history and clears them when replacing a project', () => {
  const e = state()
  e.configureAnnotation({ kind: 'highlighter', color: '#234567', strokeWidth: 31 })
  e.configureAnnotation({ kind: 'pen', strokeWidth: 11 })
  e.configureAnnotation({ kind: 'highlighter' })
  expect(state().annotationStyle).toMatchObject({ color: '#234567', strokeWidth: 31 })
  expect(state()).toMatchObject({ project: e.project, dirty: false, canUndo: false })
  e.loadProject(e.project)
  e.configureAnnotation({ kind: 'pen' })
  expect(state().annotationStyle.strokeWidth).toBe(6)
  e.configureAnnotation({ kind: 'highlighter' })
  expect(state().annotationStyle).toMatchObject({ color: '#ffda32', strokeWidth: 24 })
})
