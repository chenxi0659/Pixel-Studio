import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeAnnotation } from '../src/annotation'
import { draftProject, useEditor } from '../src/core/store'
import { makeInk } from '../src/ink'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Project } from '../src/model'
import { captureProject } from '../src/project'
import { prepareManifest } from '../src/project/pack'
import { createTextLayer } from '../src/text'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const point = { x: 10, y: 20 }
const marker = makeMarker(defaultMarker, 1, point)
const manifestBytes = (project: Project) => prepareManifest(captureProject(project)).byteLength

function markers(count: number): Project {
  // Repeated numbers are legal and leave 2 available for placeMarker.
  const layers = Array.from({ length: count }, (_, i) => ({ ...marker, id: `m${i}` }))
  return { version: 1, width: 640, height: 480, layers }
}

function nearlyFullManifest() {
  const project = markers(2)
  const target = 4 * 1024 * 1024 - 1
  const extra = target - manifestBytes(project)
  project.layers[1].name += '字'.repeat(Math.floor(extra / 3)) + 'x'.repeat(extra % 3)
  expect(manifestBytes(project)).toBe(target)
  return project
}

function loadWithRedo(project: Project) {
  const e = get()
  e.loadProject(project)
  e.select('m0')
  e.patch('m0', { rotation: 1 })
  e.markSaved(get().project)
  e.undo()
}

function rejected<T>(attempt: () => T) {
  const before = get()
  const result = attempt()
  const after = get()
  // Compare references as booleans so failures never dump the whole document.
  expect(after.project.layers.length).toBe(before.project.layers.length)
  expect(after.project === before.project).toBe(true)
  expect(after.selectedIds).toBe(before.selectedIds)
  expect(after.selectedId).toBe(before.selectedId)
  expect(after.textFocus).toBe(before.textFocus)
  expect(after.tool).toBe(before.tool)
  expect(after.annotationStyle).toBe(before.annotationStyle)
  expect(after.markerStyle).toBe(before.markerStyle)
  expect(after.canUndo).toBe(false)
  expect(after.canRedo).toBe(true)
  expect(after.dirty).toBe(true)
  expect(draftProject() === before.project).toBe(true)
  expect(manifestBytes(after.project)).toBeGreaterThan(0)

  after.redo()
  expect(get().project.layers[0].rotation).toBe(1)
  expect(get().dirty).toBe(false)
  expect(draftProject() === null).toBe(true)
  return result
}

it('accepts layer 10,000 as one reversible, saveable addition', () => {
  const e = get()
  const original = markers(9_999)
  e.loadProject(original)
  const accepted = e.add([marker])
  const added = get().project
  expect(added.layers.length).toBe(10_000)
  expect(get().selectedIds).toEqual([marker.id])
  expect(manifestBytes(added)).toBeGreaterThan(0)
  e.undo()
  expect(get().project === original).toBe(true)
  expect(get().canUndo).toBe(false)
  e.redo()
  expect(get().project === added).toBe(true)
  expect(accepted).toBe(true)
})

it('rejects both incoming group members when only one layer fits', () => {
  loadWithRedo(markers(9_999))
  const pair = ['a', 'b'].map((id) => ({ ...marker, id, groupId: 'pair' }))
  expect(rejected(() => get().add(pair))).toBe(false)
})

it('counts the whole group when duplicating a focused text member with one slot left', () => {
  const project = markers(9_999)
  project.layers[1].groupId = 'pair'
  project.layers[2] = { ...createTextLayer(1, 20, 30), id: 'text', groupId: 'pair' }
  loadWithRedo(project)
  get().requestTextEdit('text')
  expect(get().textFocus?.id).toBe('text')
  rejected(() => get().duplicate('text'))
})

it('does not split an active typing session when an addition fails', () => {
  const e = get()
  const original = markers(10_000)
  const text = createTextLayer(1, 20, 30)
  original.layers[0] = text
  e.loadProject(original)
  e.requestTextEdit(text.id)
  e.beginTextEdit(text.id)
  e.updateTextDraft(text.id, { ...text.text, content: '一' })
  const typing = get().project
  expect(e.add([marker])).toBe(false)
  expect(draftProject() === typing).toBe(true)
  e.updateTextDraft(text.id, { ...text.text, content: '一二' })
  e.endTextEdit()
  e.undo()
  expect(get().project === original).toBe(true)
  expect(get().canUndo).toBe(false)
})

describe.each([
  { limit: '10,000 layers', build: () => markers(10_000) },
  { limit: 'two layers and one byte left in the 4 MiB UTF-8 manifest', build: nearlyFullManifest },
])('V1 with $limit', ({ build }) => {
  beforeEach(() => loadWithRedo(build()))

  it('rejects add', () => {
    expect(rejected(() => get().add([marker]))).toBe(false)
  })

  it('rejects duplicate', () => {
    rejected(() => get().duplicate('m0'))
  })

  it('rejects text placement without requesting focus', () => {
    get().setTool('text')
    expect(rejected(() => get().addText(point))).toBeNull()
  })

  it('rejects a numbered marker', () => {
    get().setTool('marker')
    rejected(() => get().placeMarker(point))
  })

  it('rejects a shape', () => {
    get().setTool('annotate')
    const shape = makeAnnotation(get().annotationStyle, point, { x: 50, y: 60 }, false)!
    rejected(() => get().addAnnotation(shape))
  })

  it('rejects a stroke in continuous drawing mode', () => {
    get().setTool('annotate')
    get().configureAnnotation({ kind: 'pen' })
    const stroke = makeInk(get().annotationStyle, [point])!
    rejected(() => get().addAnnotation(stroke))
  })
})
