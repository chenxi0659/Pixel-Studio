import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import type { Layer } from '../src/model'
import { draftProject, useEditor } from '../src/core/store'
import { validateProject } from '../src/project/schema'

const image: Layer = {
  id: 'a',
  name: '素材.png',
  assetId: imageAssetId,
  x: 20,
  y: 30,
  width: 80,
  height: 100,
  rotation: 0,
  opacity: 1,
  visible: true,
}
const get = useEditor.getState
beforeEach(() => get().reset())

it('recognizes the saved revision through undo and redo', () => {
  get().add([image])
  const saved = get().project
  get().markSaved(saved)
  expect(get().dirty).toBe(false)
  get().patch('a', { rotation: 12 })
  expect(get().dirty).toBe(true)
  get().undo()
  expect(get().dirty).toBe(false)
  get().redo()
  expect(get().dirty).toBe(true)
  get().markSaved(saved)
  expect(get().dirty).toBe(true)
})

it('invalidates the disk revision without losing selection, history or recoverability', () => {
  get().add([image])
  const saved = get().project
  get().markSaved(saved)
  get().patch('a', { rotation: 16 })
  const edit = get().project
  get().undo()
  get().invalidateSavepoint()
  expect(get()).toMatchObject({ selectedId: 'a', dirty: true, canRedo: true })
  expect(draftProject()).toBe(saved)
  get().redo()
  expect(draftProject()).toBe(edit)
  get().undo()
  expect(get().dirty).toBe(true)
  get().markSaved(saved)
  expect(draftProject()).toBeNull()
})

it('1F restores selection, draft and save point across one noncontiguous deletion', () => {
  const e = get()
  const layers = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ ...image, id }))
  const saved = { ...e.project, layers }
  e.loadProject(saved)
  e.selectMany(['d', 'b'])
  e.remove('b')
  const deleted = get().project
  expect(deleted.layers.map((l) => l.id)).toEqual(['a', 'c', 'e'])
  expect(draftProject()).toBe(deleted)
  expect.soft(get()).toMatchObject({ selectedIds: ['c'], selectedId: 'c', dirty: true })
  e.undo()
  expect(get().project).toBe(saved)
  expect(get()).toMatchObject({
    selectedIds: ['d', 'b'],
    selectedId: 'b',
    dirty: false,
    canUndo: false,
  })
  expect(draftProject()).toBeNull()
  e.redo()
  expect(get().project).toBe(deleted)
  expect(draftProject()).toBe(deleted)
  e.markSaved(deleted)
  e.undo()
  expect(draftProject()).toBe(saved)
  expect(get().dirty).toBe(true)
  e.redo()
  expect(get()).toMatchObject({ selectedIds: ['c'], selectedId: 'c', dirty: false, canRedo: false })
  expect(draftProject()).toBeNull()
})

it('1F a locked selection cannot change the save point, draft or redo branch', () => {
  const e = get()
  const saved = { ...e.project, layers: [image, { ...image, id: 'b', locked: true }] }
  e.loadProject(saved)
  e.selectMany(['b', 'a'])
  e.patch('a', { rotation: 30 })
  e.undo()
  const before = get()
  e.remove('a')
  expect(get()).toBe(before)
  expect(get()).toMatchObject({ selectedIds: ['b', 'a'], dirty: false, canRedo: true })
  expect(draftProject()).toBeNull()
  e.redo()
  expect(get().project.layers[0].rotation).toBe(30)
})

it('restores a draft without a saved revision, even after undoing a new edit', () => {
  get().add([image])
  const original = get().project
  get().loadProject(original, 'draft')
  expect(get().canUndo).toBe(false)
  expect(get().dirty).toBe(true)
  get().patch('a', { rotation: 20 })
  get().undo()
  expect(draftProject()).toBe(original)
  expect(get().dirty).toBe(true)
  get().markSaved(original)
  expect(draftProject()).toBeNull()
})

it('keeps text placement out of drafts, crop, privacy and replacement projects', () => {
  const e = get()
  e.add([image])
  const saved = get().project
  e.markSaved(saved)
  e.beginCrop()
  e.setTool('text')
  expect(get().tool).toBe('select')
  e.cancelCrop()
  e.beginPrivacy()
  e.setTool('text')
  expect(get().tool).toBe('select')
  e.endPrivacy()
  e.setTool('text')
  expect(get().selectedId).toBe(image.id)
  expect(draftProject()).toBeNull()
  e.loadProject(saved)
  expect(e.addText({ x: 5, y: 15 })).toBeNull()
  expect(get()).toMatchObject({ tool: 'select', selectedIds: [], canUndo: false, dirty: false })
})

it('excludes cancellable image previews but includes typing before blur', () => {
  get().add([image])
  const original = get().project
  get().previewAdjustments('a', { brightness: 30 })
  expect(draftProject()).toBe(original)
  get().finishAdjustments(true)
  expect(draftProject()).toBe(original)
  get().previewDecoration('a', { shadow: true })
  expect(draftProject()).toBe(original)
  get().finishDecoration()
  expect(draftProject()).toBe(get().project)
  expect(draftProject()).not.toBe(original)
  get().setTool('text')
  const textId = get().addText({ x: 150, y: 75 })!
  const text = get().project.layers.at(-1)!.text!
  get().beginTextEdit(textId)
  get().updateTextDraft(textId, { ...text, content: '正在编辑' })
  expect(draftProject()?.layers.at(-1)?.text?.content).toBe('正在编辑')
})

it('opens a complete clean document and starts a fresh undo stack', () => {
  get().add([image])
  const opened = { version: 1 as const, width: 10, height: 20, layers: [{ ...image, id: 'b' }] }
  get().loadProject(opened)
  expect(get().project).toBe(opened)
  expect(get().selectedIds).toEqual([])
  expect(get().dirty).toBe(false)
  expect(get().canUndo).toBe(false)
  get().undo()
  expect(get().project).toBe(opened)
})

it('validates all layer kinds and keeps nested editor data', () => {
  const base = { ...image, assetId: undefined }
  const project = {
    version: 1,
    width: 1920,
    height: 1080,
    layers: [
      { ...image, adjustments: { exposure: 30 }, decoration: { shadow: true } },
      { ...base, id: 'b', marker: { number: 9999, color: '#ff453a' } },
      {
        ...base,
        id: 'c',
        annotation: { kind: 'pen', color: '#ffffff', fill: null, strokeWidth: 6 },
        ink: [{ x: 0, y: 1 }],
      },
      {
        ...base,
        id: 'd',
        text: {
          content: '复原',
          fontFamily: 'Arial',
          fontSize: 12,
          color: '#ffffff',
          bold: false,
          italic: true,
          underline: false,
          align: 'center',
          lineHeight: 1.2,
          background: null,
          stroke: null,
          strokeWidth: 0,
          shadow: null,
          shadowBlur: 0,
          shadowX: 0,
          shadowY: 0,
        },
      },
    ],
  }
  expect(validateProject(project)).toEqual(project)
})

it('rejects malformed variant and nested numbers before loading', () => {
  const project = { version: 1, width: 1920, height: 1080, layers: [image] }
  for (const item of [
    { ...image, width: Infinity },
    { ...image, crop: { x: 0.9, y: 0.9, width: 0.5, height: 0.5 } },
    { ...image, decoration: { shadowBlur: 'large' } },
    { ...image, marker: { number: 1, color: '#ffffff' } },
  ])
    expect(() => validateProject({ ...project, layers: [item] })).toThrow()
  expect(() => validateProject({ ...project, layers: [image, image] })).toThrow()
  expect(() => validateProject({ ...project, version: 3 })).toThrow()
})
