import { beforeEach, expect, it, vi } from 'vitest'
import { imageAssetId } from './image-fixture'
import { normalizeAdjustments } from '../src/adjustments'
import { defaultAnnotation, makeAnnotation } from '../src/annotation'
import { draftProject, onEditError, useEditor } from '../src/core/store'
import { normalizeDecoration } from '../src/decoration'
import type { Editor, Layer, Project } from '../src/model'
import { captureProject } from '../src/project'
import { prepareManifest } from '../src/project/pack'
import { createTextLayer } from '../src/text'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const limit = 4 * 1024 * 1024
const manifestBytes = (project: Project) => prepareManifest(captureProject(project)).byteLength
const image: Layer = {
  id: 'photo',
  assetId: imageAssetId,
  name: '旧',
  x: 50,
  y: 50,
  width: 100,
  height: 100,
  rotation: 0,
  opacity: 1,
  visible: true,
}
const errors: string[] = []

beforeEach(() => {
  errors.length = 0
  return onEditError((message) => errors.push(message))
})

function load(layer: Layer, spareBytes = 0, ...additional: Layer[]) {
  // Pad a separate layer so the edited name, text and image settings stay small.
  const padding = createTextLayer(2, 20, 20)
  const targets = [layer, ...additional]
  const project: Project = { version: 1, width: 640, height: 480, layers: [...targets, padding] }
  padding.name += 'x'.repeat(limit - spareBytes - manifestBytes(project))
  expect(manifestBytes(project)).toBe(limit - spareBytes)
  get().loadProject(project)
  get().selectMany(targets.map((item) => item.id))
  return project
}

// Keep failed assertions readable even when the document contains 4 MiB of text.
function status(state: Editor) {
  const { selectedId, selectedIds, tool, textFocus, privacy, dirty, canUndo, canRedo } = state
  return { selectedId, selectedIds, tool, textFocus, privacy, dirty, canUndo, canRedo }
}

function rejected<T>(attempt: () => T) {
  const before = get()
  const draft = draftProject()
  expect(errors.length).toBe(0)
  const result = attempt()
  const after = get()
  expect.soft(() => manifestBytes(after.project)).not.toThrow()
  expect({
    ...status(after),
    sameProject: after.project === before.project,
    sameDraft: draftProject() === draft,
    notices: errors.length,
  }).toEqual({ ...status(before), sameProject: true, sameDraft: true, notices: 1 })
  expect(errors[0].trim().length).toBeGreaterThan(0)
  return result
}

function expectOneStep(original: Project) {
  const edited = get().project
  expect(edited !== original).toBe(true)
  expect(draftProject() === edited).toBe(true)
  expect(manifestBytes(edited)).toBeLessThanOrEqual(limit)
  get().undo()
  expect(get().project === original).toBe(true)
  expect(get().canUndo).toBe(false)
  expect(get().dirty).toBe(false)
  get().redo()
  expect(get().project === edited).toBe(true)
  expect(get().canRedo).toBe(false)
}

it('accepts a Chinese rename at exactly 4 MiB of UTF-8 as one undo step', () => {
  const original = load(image, 3)
  expect(get().patch(image.id, { name: '新名' })).toBe(true)
  expect(get().project.layers[0].name).toBe('新名')
  expect(manifestBytes(get().project)).toBe(limit)
  expectOneStep(original)
  expect(errors.length).toBe(0)
})

it('rejects a Chinese rename one byte over the limit and keeps redo to the saved project', () => {
  const original = load(image, 2)
  const e = get()
  e.selectMany([original.layers[1].id, image.id])
  e.patch(image.id, { rotation: 1 })
  const saved = get().project
  e.markSaved(saved)
  e.undo()
  expect(get().canRedo).toBe(true)
  expect(get().dirty).toBe(true)
  expect(rejected(() => e.patch(image.id, { name: '新名' }))).toBe(false)
  expect(get().project.layers[0].name).toBe('旧')
  e.redo()
  expect(get().project === saved).toBe(true)
  expect(get().dirty).toBe(false)
  expect(draftProject() === null).toBe(true)
})

it('rejects the whole patchMany batch when only the first rotation fits', () => {
  load(image, 0, { ...image, id: 'other' })
  const updates = { [image.id]: { rotation: 1 }, other: { rotation: 10 } }
  expect(rejected(() => get().patchMany(updates))).toBe(false)
})

it.each(['updateTextDraft', 'setText'] as const)(
  'keeps typing in one session after an over-budget %s',
  (command) => {
    const layer = createTextLayer(1, 100, 100)
    const original = load(layer)
    const e = get()
    const typed = { ...layer.text, content: '春夏秋冬' }
    e.beginTextEdit(layer.id)
    e.updateTextDraft(layer.id, typed)
    expect(get().project.layers[0].text?.content).toBe(typed.content)
    expect(draftProject() === get().project).toBe(true)
    if (command === 'updateTextDraft')
      rejected(() => e.updateTextDraft(layer.id, { ...typed, content: '春夏秋冬雪' }))
    else
      expect(rejected(() => e.setText(layer.id, { ...typed, background: '#ffffff' }))).toBe(false)
    expect(get().project.layers[0].text).toEqual(typed)
    e.updateTextDraft(layer.id, { ...typed, content: '春夏秋' })
    e.endTextEdit()
    expect(get().project.layers[0].text?.content).toBe('春夏秋')
    expectOneStep(original)
  },
)

it.each([
  { count: 1, spare: 0, limit: '4 MiB' },
  { count: 10_000, spare: 1024, limit: '10,000 regions' },
])('keeps the active redaction and clean history at $limit', ({ count, spare }) => {
  const box = { kind: 'rect' as const, rect: { x: 0, y: 0, width: 0.25, height: 0.25 } }
  const style = { effect: 'solid' as const, color: '#123456', strength: 16, brushSize: 40 }
  const redactions = Array.from({ length: count }, (_, i) => ({ ...box, ...style, id: `r${i}` }))
  load({ ...image, redactions }, spare)
  const e = get()
  e.beginPrivacy()
  e.selectRedaction('r0')
  expect(get().privacy?.activeId).toBe('r0')
  rejected(() => e.addRedaction({ kind: 'rect', rect: { ...box.rect, x: 0.5 } }))
  expect(get().privacy?.activeId).toBe('r0')
  expect(get().project.layers[0].redactions?.length).toBe(count)
})

it('retains the crop draft and aspect ratio when applying it would exceed 4 MiB', () => {
  load(image)
  const e = get()
  const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.25 }
  e.beginCrop()
  e.setCropRatio(2)
  e.setCropDraft(crop)
  rejected(e.applyCrop)
  expect(get().cropDraft).toEqual(crop)
  expect(get().cropRatio).toBe(2)
})

it('keeps the picker sample when adding a fill would exceed 4 MiB', () => {
  const sample = { x: 20, y: 30, hex: '#123456', alpha: 255 }
  load(makeAnnotation({ ...defaultAnnotation, kind: 'rect' }, { x: 0, y: 0 }, sample, false)!)
  const e = get()
  e.setTool('picker')
  e.pickPixel(sample)
  rejected(() => e.applyPicked('fill'))
  expect(get().picked).toEqual(sample)
  expect(get().hoverPixel).toEqual(sample)
})

it.each(['resize', 'applyCollage'])('does not fit the view after a rejected %s', (command) => {
  load(image, 0, { ...image, id: 'other' })
  const e = get()
  const view = { x: 37, y: -20, zoom: 2 }
  e.setView(view)
  rejected(() => {
    if (command === 'resize') e.resize(2048, 1024)
    else
      e.applyCollage({
        mode: 'horizontal',
        size: 1024,
        gap: 0,
        margin: 0,
        fitBoard: true,
        unifyDecoration: false,
      })
  })
  expect(get().view).toEqual(view)
})

it('can still cancel a drag after a rejected setAdjustments during the same preview', () => {
  const original = load({ ...image, adjustments: normalizeAdjustments({ brightness: 1 }) })
  const e = get()
  e.previewAdjustments(image.id, { brightness: 2 })
  e.previewAdjustments(image.id, { brightness: 3 })
  expect(get().project.layers[0].adjustments?.brightness).toBe(3)
  rejected(() => e.setAdjustments(image.id, { brightness: 10 }))
  e.finishAdjustments(true)
  expect(get().project === original).toBe(true)
  expect(get().canUndo).toBe(false)
  expect(get().dirty).toBe(false)
})

it.each(['adjustments', 'decoration'] as const)(
  'keeps the last valid %s preview and coalesces the rest of the drag',
  (kind) => {
    const adjustments = kind === 'adjustments'
    const original = load({
      ...image,
      ...(adjustments
        ? { adjustments: normalizeAdjustments({ brightness: 1 }) }
        : { decoration: normalizeDecoration({ radius: 1 }) }),
    })
    const e = get()
    const preview = (value: number) => {
      if (adjustments) e.previewAdjustments(image.id, { brightness: value })
      else e.previewDecoration(image.id, { radius: value })
    }
    const value = () => {
      const layer = get().project.layers[0]
      return adjustments ? layer.adjustments?.brightness : layer.decoration?.radius
    }
    preview(2)
    expect(value()).toBe(2)
    expect(draftProject() === null).toBe(true)
    rejected(() => preview(10))
    expect(value()).toBe(2)
    preview(3)
    if (adjustments) e.finishAdjustments()
    else e.finishDecoration()
    expect(value()).toBe(3)
    expectOneStep(original)
  },
)
