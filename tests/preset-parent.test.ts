import { PNG } from 'pngjs'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { collect, importLayer } from '../src/assets'
import { MAX_COORDINATE } from '../src/core/size'
import { draftProject, onEditError, useEditor } from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Editor, Layer, PresetWindow } from '../src/model'
import { captureProject } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { validateProject } from '../src/project/schema'
import { contextActions } from '../src/ui/layerActions'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const parent = () => get().project.layers[1]
const errors = vi.fn()
const mixed = ['right', 'left', 'mask']

async function original(blue: number) {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([10, 30, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${blue}.png`, {
    type: 'image/png',
  })
  const layer = await importLayer(file, get().project, 0)
  return { ...layer, assetId: layer.assetId! }
}

beforeEach(async () => {
  errors.mockClear()
  onTestFinished(onEditError(errors))
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  const photo = await original(64)
  const background = await original(192)
  const image: PresetWindow['image'] = {
    ...photo,
    id: 'first',
    x: 70,
    y: 20,
    width: 120,
    height: 120,
    rotation: 30,
    flipX: true,
    redactions: [
      {
        id: 'cover',
        kind: 'brush',
        points: [{ x: 0.2, y: 0.5 }],
        brushSize: 10,
        color: '#112233',
        strength: 8,
        effect: 'solid',
        layerState: { locked: true },
      },
    ],
  }
  // The edited windows span [40, 200] × [-20, 60]. Their centre (120, 20) differs
  // from both the local origin and the original background centre (130, 65).
  const mask: Layer = {
    id: 'mask',
    name: '双窗',
    x: 150,
    y: 100,
    width: 240,
    height: 120,
    rotation: 0,
    opacity: 1,
    visible: true,
    preset: {
      x: -30,
      y: 70,
      scale: 1.5,
      backgroundFrame: { left: 0, top: 0, right: 260, bottom: 130 },
      background: { kind: 'image', image: { ...background, id: 'back' } },
      windows: [
        { id: 'a', frame: { left: 40, top: -20, right: 100, bottom: 60 }, image },
        {
          id: 'b',
          frame: { left: 115, top: 0, right: 200, bottom: 50 },
          image: { ...image, id: 'second', x: 160 },
        },
      ],
    },
  }
  const left = { ...photo, id: 'left', x: 0, y: 300, width: 40, height: 50 }
  const right = { ...makeMarker(defaultMarker, 1, { x: 480, y: 200 }), id: 'right' }
  get().loadProject(
    validateProject({ version: 3, width: 640, height: 480, layers: [left, mask, right] }),
  )
  get().select('mask')
})

afterEach(() => {
  get().reset()
  collect(new Set())
  vi.unstubAllGlobals()
})

function expectOneStep({ project, selectedIds, selectedId }: Editor) {
  const edited = get().project
  expect(edited).not.toBe(project)
  expect(validateProject(edited).version).toBe(3)
  expect(get()).toMatchObject({
    selectedIds,
    selectedId,
    dirty: true,
    canUndo: true,
    canRedo: false,
  })
  expect(draftProject()).toBe(edited)
  get().undo()
  expect(get().project).toBe(project)
  expect(get()).toMatchObject({
    selectedIds,
    selectedId,
    dirty: false,
    canUndo: false,
    canRedo: true,
  })
  expect(draftProject()).toBeNull()
  get().redo()
  expect(get().project).toBe(edited)
  expect(get()).toMatchObject({ selectedIds, selectedId, dirty: true, canRedo: false })
  expect(errors).not.toHaveBeenCalled()
}

it('scales about the current control box and preserves all local pictures, frames and covers', () => {
  const before = get()
  const original = structuredClone(parent())
  expect(before.patch('mask', { width: 360, height: 180 })).toBe(true)
  expect(parent()).toEqual({
    ...original,
    width: 360,
    height: 180,
    preset: { ...original.preset, x: -120, y: 55, scale: 2.25 },
  })
  expect(before.project.layers[1]).toEqual(original)
  expect(captureProject(get().project).files).toHaveLength(2)
  expectOneStep(before)
})

it('accepts a new centre and a proportional size in the same patchMany gesture', () => {
  const before = get()
  const target = { x: 0, y: -40.5, width: 120, height: 60 }
  expect(before.patchMany({ mask: target })).toBe(true)
  expect(parent()).toMatchObject({
    ...target,
    rotation: 0,
    preset: { x: -90, y: -55.5, scale: 0.75 },
  })
  expectOneStep(before)
})

it('reprojects fractional dimensions exactly enough for the V3 manifest', () => {
  const before = get()
  const target = { x: 511.2, y: 29.1, width: 182.4, height: 91.2 }
  expect(before.patch('mask', target)).toBe(true)
  for (const key of ['x', 'y', 'width', 'height'] as const)
    expect(parent()[key]).toBeCloseTo(target[key], 9)
  expect(parent().preset!.scale).toBeCloseTo(1.14, 12)
  expectOneStep(before)
})

it.each([
  ['left', 120, 100],
  ['center', 320, 100],
  ['right', 520, 100],
  ['top', 150, 60],
  ['middle', 150, 240],
  ['bottom', 150, 420],
] as const)('aligns the projected window union to the board: %s', (mode, x, y) => {
  const before = get()
  before.align(mode)
  expect(parent()).toMatchObject({ x, y, preset: { x: x - 180, y: y - 30, scale: 1.5 } })
  expectOneStep(before)
})

it('distributes one preset between ordinary objects using their visible control boxes', () => {
  get().selectMany(mixed)
  const before = get()
  before.align('spaceX')
  // The neighbouring edges are 20 and 448, leaving 94 px on either side of the preset.
  expect(parent()).toMatchObject({ x: 234, y: 100, preset: { x: 54, y: 70 } })
  for (const i of [0, 2]) expect(get().project.layers[i]).toBe(before.project.layers[i])
  expectOneStep(before)
})

it('publishes a mixed translation once and restores selection order, primary layer and history', () => {
  get().selectMany(mixed)
  const before = get()
  const publish = vi.fn()
  onTestFinished(useEditor.subscribe(publish))
  expect(
    before.patchMany({
      right: { x: 493, y: 192 },
      mask: { x: 163, y: 92 },
      left: { x: 13, y: 292 },
    }),
  ).toBe(true)
  expect(publish).toHaveBeenCalledTimes(1)
  expect(get().project.layers).toMatchObject([
    { id: 'left', x: 13, y: 292 },
    { id: 'mask', x: 163, y: 92, preset: { x: -17, y: 62, scale: 1.5 } },
    { id: 'right', x: 493, y: 192 },
  ])
  expectOneStep(before)
})

it('refuses even a proportional resize in a mixed batch, then accepts the same size alone', () => {
  const resize = { width: 480, height: 240 }
  get().selectMany(mixed)
  const before = get()
  expect(before.patchMany({ left: { x: 20 }, mask: resize, right: { x: 960 } })).toBe(false)
  expect(get()).toBe(before)
  expect(draftProject()).toBeNull()
  get().select('mask')
  expect(get().patchMany({ mask: resize })).toBe(true)
  expect(parent()).toMatchObject({ ...resize, x: 150, y: 100, preset: { scale: 3 } })
})

it('allows parent metadata but keeps lock restrictions atomic until a separate unlock', () => {
  const original = structuredClone(parent())
  const meta = { name: '新名称', opacity: 0.4, locked: true }
  expect(get().patch('mask', meta)).toBe(true)
  expect(parent()).toEqual({ ...original, ...meta })
  expect(get().patchMany({ mask: { visible: false, name: '暂时隐藏' } })).toBe(true)
  expect(parent()).toMatchObject({ locked: true, visible: false, name: '暂时隐藏' })
  get().selectMany(mixed)
  const locked = get()
  expect(locked.patch('mask', { locked: false, x: 12 })).toBe(false)
  expect(locked.patchMany({ left: { x: 52 }, mask: { opacity: 0.1 } })).toBe(false)
  locked.align('right')
  expect(get()).toBe(locked)
  expect(locked.patch('mask', { locked: false, visible: true })).toBe(true)
  expect(parent().locked).toBeUndefined()
  expect(get().patch('mask', { y: 85 })).toBe(true)
  expect(parent()).toMatchObject({ visible: true, y: 85, preset: { y: 55 } })
  expect(parent().preset).toEqual({ ...original.preset, y: 55 })
})

it('keeps window pictures and the image background out of top-level edits and selection', () => {
  const before = get()
  const ids = ['first', 'second', 'back']
  for (const id of ids) expect(get().patch(id, { name: '替换' })).toBe(false)
  get().selectMany([...ids, 'mask'])
  expect(get()).toBe(before)
})

it('blocks grouping the whole mixed selection and still groups ordinary siblings', () => {
  get().selectMany(mixed)
  const before = get()
  before.group()
  expect(get()).toBe(before)
  get().selectMany(['left', 'right'])
  get().group()
  const [left, mask, right] = get().project.layers
  expect(left.groupId).toBeTruthy()
  expect(right.groupId).toBe(left.groupId)
  expect(mask).toBe(before.project.layers[1])
  get().selectMany(['mask', 'left'])
  const grouped = get()
  grouped.group()
  grouped.ungroup()
  expect(get()).toBe(grouped)
  expect(contextActions(grouped.project.layers, grouped.selectedIds, 'left').canUngroup).toBe(false)
})

it('disables the group command even when the menu opens on an ordinary sibling', () => {
  const { layers } = get().project
  expect(contextActions(layers, mixed, 'left').canGroup).toBe(false)
  expect(contextActions(layers, ['right', 'left'], 'left').canGroup).toBe(true)
})

it('rejects forbidden keys, invalid geometry and payload replacement without losing redo', () => {
  get().selectMany(mixed)
  expect(get().patch('right', { rotation: 30 })).toBe(true)
  const edited = get().project
  get().undo()
  const before = get()
  const forbidden: Partial<Layer>[] = [
    { rotation: 0 },
    { rotation: 20 },
    { flipX: true },
    { flipY: false },
    { groupId: 'ordinary' },
    { width: 240 },
    { width: 241 },
    { height: 60 },
    { width: 240, height: 121 },
    { width: 0, height: 0 },
    { width: -240, height: -120 },
    { width: NaN, height: 60 },
    { x: Infinity },
    { y: NaN },
    { opacity: 1.1 },
    { opacity: -0.01 },
    // The windows fit, but the fixed background extends 210 px to the right of the new centre.
    { x: MAX_COORDINATE - 130 },
    { mask: 'circle' },
    { adjustments: { brightness: 10 } },
    { marker: { number: 2, color: '#112233' } },
    { id: 'new-id' },
    { assetId: before.project.layers[0].assetId },
    { redactions: [] },
    { preset: undefined },
    { preset: { ...parent().preset!, background: { kind: 'transparent' } } },
  ]
  for (const invalid of forbidden) {
    const patch = { name: '不能部分提交', ...invalid }
    const label = Object.entries(invalid)
      .map(([key, value]) => `${key}=${value}`)
      .join(', ')
    expect(get().patch('mask', patch), label).toBe(false)
    expect(get().patchMany({ left: { x: 10 }, mask: invalid, right: { x: 490 } }), label).toBe(
      false,
    )
    expect(get()).toBe(before)
    expect(draftProject()).toBeNull()
  }
  expect(get().patchMany({ mask: { x: 180 }, right: { opacity: NaN } })).toBe(false)
  expect(get()).toBe(before)
  get().redo()
  expect(get().project).toBe(edited)
})

it('does not publish unchanged geometry or discard a pending redo', () => {
  expect(get().patch('left', { y: 25 })).toBe(true)
  get().undo()
  const before = get()
  expect(before.patch('mask', { x: 150, y: 100, width: 240, height: 120, locked: false })).toBe(
    false,
  )
  expect(get()).toBe(before)
  expect(errors).not.toHaveBeenCalled()
})

it('keeps an active slider session intact when a mixed edit exceeds the V3 manifest budget', () => {
  get().select('left')
  const source = get().project
  get().previewAdjustments('left', { brightness: 25 })
  const preview = get()
  expect(preview.project).not.toBe(source)
  expect(
    preview.patchMany({ left: { x: 45 }, mask: { name: 'x'.repeat(MAX_MANIFEST_BYTES) } }),
  ).toBe(false)
  expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/清单条目大小/))
  expect(get()).toBe(preview)
  expect(draftProject()).toBeNull()
  get().finishAdjustments(true)
  expect(get().project).toBe(source)
  expect(get()).toMatchObject({ canUndo: false, dirty: false })
})
