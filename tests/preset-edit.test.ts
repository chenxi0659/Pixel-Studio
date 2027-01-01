import { PNG } from 'pngjs'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { collect, importLayer } from '../src/assets'
import { shortcut } from '../src/core/keys'
import { createPresetDraft } from '../src/core/preset'
import { showPresetRedactions } from '../src/core/presetEdit'
import {
  draftProject,
  onAssetReferencesChanged,
  onEditError,
  retainedIds,
  useEditor,
} from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Actions, Layer, PresetChange, PresetParent, Project, Redaction } from '../src/model'
import { captureProject } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { measureManifest } from '../src/project/pack'
import { validateProject } from '../src/project/schema'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const parent = () => get().presetEdit!.parent
const errors = vi.fn()
const files = vi.fn()
const slots = [
  { id: 'west', frame: { left: 0, top: 0, right: 140, bottom: 160 } },
  { id: 'east', frame: { left: 160, top: 0, right: 320, bottom: 160 } },
]
const rows = [
  { id: 'north', frame: { left: 0, top: 0, right: 320, bottom: 60 } },
  { id: 'south', frame: { left: 0, top: 80, right: 320, bottom: 160 } },
]
const move = (x: number, y = 0) => ({ kind: 'window', handle: 'move', delta: { x, y } }) as const

function press(key: string, ctrlKey = false, repeat = false) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), {
    key,
    ctrlKey,
    repeat,
  }) as KeyboardEvent
  const actions: Actions = {
    busy: null,
    autosaveMode: 'draft',
    projectName: null,
    projectConflict: false,
    projectWritable: true,
    setAutosaveMode: vi.fn(),
    dismissNotice: vi.fn(),
    importImages: files,
    insertMaterial: vi.fn(),
    exportLayers: files,
    exportPng: files,
    exportImage: vi.fn(),
    copyImage: vi.fn(),
    newProject: files,
    openProject: files,
    saveProject: files,
    saveProjectAs: files,
  }
  shortcut(event, actions)
  return event.defaultPrevented
}

async function photo(id: string, blue: number) {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([20, 40, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${id}.png`, { type: 'image/png' })
  const image = await importLayer(file, get().project, 0)
  return { ...image, id, width: 80, height: 80, x: blue, y: 50 }
}

beforeEach(async () => {
  errors.mockClear()
  files.mockClear()
  onTestFinished(onEditError(errors))
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  const [low, high, above] = await Promise.all([
    photo('low', 40),
    photo('high', 160),
    photo('above', 220),
  ])
  const below = { ...makeMarker(defaultMarker, 1, { x: 10, y: 20 }), id: 'below' }
  const middle = { ...makeMarker(defaultMarker, 2, { x: 20, y: 30 }), id: 'middle' }
  const covered: Layer = {
    ...low,
    flipX: true,
    crop: { x: 0.1, y: 0.2, width: 0.8, height: 0.7 },
    adjustments: { exposure: 25 },
    redactions: [
      {
        id: 'cover',
        kind: 'brush',
        points: [{ x: 0.25, y: 0.5 }],
        effect: 'solid',
        brushSize: 10,
        strength: 8,
        color: '#445566',
        layerState: { locked: true },
      },
    ],
  }
  const layers = [below, covered, middle, high, above]
  get().loadProject(validateProject({ version: 2, width: 320, height: 160, layers }))
  get().selectMany(['high', 'low'])
})

afterEach(() => {
  get().reset()
  get().setRedactionGesture(false)
  collect(new Set())
  vi.unstubAllGlobals()
})

// Load a saved V3 directly so a failure in creation cannot hide edit regressions.
function loadPreset(flags: Partial<Pick<Layer, 'visible' | 'locked'>> = {}) {
  const [below, low, middle, high, above] = get().project.layers
  const draft = createPresetDraft([low, high], slots)
  Object.assign(draft.windows[0].image, flags)
  const mask: PresetParent = {
    id: 'mask',
    name: '双窗',
    x: 160,
    y: 80,
    width: 320,
    height: 160,
    opacity: 1,
    rotation: 0,
    visible: true,
    preset: { ...draft, background: { kind: 'transparent' } },
  }
  const layers = [below, middle, mask, above]
  const project = validateProject({ ...get().project, version: 3, layers })
  get().loadProject(project)
  get().select('above')
  return project
}

function unchanged() {
  const { project, selectedId, selectedIds, dirty, canUndo, canRedo } = get()
  const draft = draftProject()
  return () => {
    expect(get().project).toBe(project)
    expect(get()).toMatchObject({ selectedId, selectedIds, dirty, canUndo, canRedo })
    expect(draftProject()).toBe(draft)
  }
}

it.each([
  ['多图预设 · 2 张 副本 副本', '多图预设 · 3 张 副本 副本'],
  ['多图预设 · 7 张', '多图预设 · 7 张'],
  ['多图预设 · 2 张 副本备份', '多图预设 · 2 张 副本备份'],
])('only updates the count on a generated preset name: %s', (name, expected) => {
  loadPreset()
  expect(get().patch('mask', { name })).toBe(true)
  expect(get().editPreset('mask')).toBe(true)
  const third = { id: 'third', frame: { left: 140, top: 0, right: 160, bottom: 160 } }
  expect(
    get().beginPresetReflow({ addLayerIds: ['above'], removeWindowIds: [] }, [...slots, third]),
  ).toBe(true)
  expect(parent().name).toBe(expected)
  expect(get().applyPreset()).toBe(true)
  expect(get().project.layers.find((l) => l.id === 'mask')?.name).toBe(expected)
})

function checkEditHistory(...steps: Project[]) {
  get().exitPreset()
  expect(get().presetEdit).toBeNull()
  for (let i = steps.length - 1; i >= 0; i--) {
    const project = steps[i]
    expect(get().project).toBe(project)
    expect(validateProject(project).version).toBe(3)
    expect(get()).toMatchObject({ selectedIds: ['mask'], selectedId: 'mask', canUndo: i > 0 })
    expect(draftProject()).toBe(i ? project : null)
    if (i) get().undo()
  }
  for (const step of steps.slice(1)) {
    get().redo()
    expect(get().project).toBe(step)
  }
  expect(get().canRedo).toBe(false)
  expect(errors).not.toHaveBeenCalled()
}

it('cancels a modified preview without touching the draft, assets or either history branch', () => {
  expect(get().patch('middle', { x: 25 })).toBe(true)
  expect(get().patch('middle', { x: 30 })).toBe(true)
  const redo = get().project
  get().undo()
  const original = structuredClone(get().project)
  const check = unchanged()
  const ids = retainedIds()
  const sweep = vi.fn()
  onTestFinished(onAssetReferencesChanged(sweep))
  expect(get().beginPreset(slots)).toBe(true)
  expect(get().presetEdit?.mode).toBe('create')
  get().undo()
  check()
  get().redo()
  check()
  expect(get().updatePreset({ kind: 'layout', slots: rows })).toBe(true)
  expect(parent().preset.windows.map((w) => w.frame)).toEqual(rows.map((s) => s.frame))
  expect(parent().preset.windows.map((w) => w.image.id)).toEqual(['low', 'high'])
  expect(parent().preset.windows.some((w) => w.id === get().presetEdit?.windowId)).toBe(true)
  expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: 'above' })).toBe(true)
  get().selectPresetWindow(parent().preset.windows[0].id, 'window')
  expect(get().beginPresetGesture()).toBe(true)
  get().previewPresetGesture(move(-18))
  get().finishPresetGesture()
  expect(parent().preset.windows[0].frame.left).toBe(-18)
  check()
  get().exitPreset()
  check()
  expect(get()).toMatchObject({ presetEdit: null, presetGesture: null })
  expect(get().project).toEqual(original)
  expect(retainedIds()).toEqual(ids)
  expect(sweep).not.toHaveBeenCalled()
  get().redo()
  expect(get().project).toBe(redo)
  expect(errors).not.toHaveBeenCalled()
})

it('applies the edited preview at the highest selected index, promoting V2 and selecting the parent in one step', () => {
  const source = get().project
  const [below, low, middle, high, above] = source.layers
  const check = unchanged()
  expect(get().beginPreset(slots)).toBe(true)
  const [west, east] = parent().preset.windows
  expect(west).toMatchObject({
    ...slots[0],
    image: { ...low, x: 70, y: 80, width: 160, height: 160 },
  })
  expect(east).toMatchObject({ ...slots[1], image: { id: high.id, assetId: high.assetId } })
  get().selectPresetWindow('east', 'image')
  expect(get().updatePreset({ kind: 'picture', opacity: 0.4 })).toBe(true)
  expect(get().updatePreset({ kind: 'background', value: 'solid', color: '#123456' })).toBe(true)
  const preview = parent()
  expect(preview.preset.windows[1].image.opacity).toBe(0.4)
  expect(preview.preset.background).toEqual({ kind: 'solid', color: '#123456' })
  expect(high.opacity).toBe(1)
  check()
  const published: Project[] = []
  onTestFinished(
    useEditor.subscribe((s, prev) => {
      if (s.project !== prev.project) published.push(s.project)
    }),
  )
  expect(get().applyPreset()).toBe(true)
  const applied = get().project
  expect(published).toEqual([applied])
  expect(validateProject(applied)).toEqual({
    ...source,
    version: 3,
    layers: [below, middle, preview, above],
  })
  expect(captureProject(applied).files).toHaveLength(3)
  expect(get()).toMatchObject({
    selectedIds: [preview.id],
    selectedId: preview.id,
    presetEdit: null,
    presetGesture: null,
    dirty: true,
    canUndo: true,
    canRedo: false,
  })
  expect(draftProject()).toBe(applied)
  get().undo()
  expect(get().project).toBe(source)
  expect(get()).toMatchObject({
    selectedIds: ['high', 'low'],
    selectedId: 'low',
    dirty: false,
    canUndo: false,
  })
  expect(draftProject()).toBeNull()
  get().redo()
  expect(get().project).toBe(applied)
  expect(get()).toMatchObject({ selectedIds: [preview.id], selectedId: preview.id, canRedo: false })
  expect(errors).not.toHaveBeenCalled()
})

it('rejects mixed, single, grouped, locked and hidden sources and invalid slot assignments', () => {
  const original = get().project
  for (const ids of [[], ['low'], ['low', 'middle'], ['low', 'high', 'above']]) {
    get().selectMany(ids)
    const check = unchanged()
    expect(get().beginPreset(slots)).toBe(false)
    check()
  }
  get().selectMany(['low', 'high'])
  for (const invalid of [
    [slots[0]],
    [slots[0], slots[0]],
    [slots[0], { ...slots[0], id: 'overlap' }],
  ]) {
    expect(get().beginPreset(invalid)).toBe(false)
    expect(get().presetEdit).toBeNull()
  }
  for (const change of [{ locked: true }, { visible: false }, { groupId: 'group' }]) {
    const layers = original.layers.map((l) => (l.id === 'low' ? { ...l, ...change } : l))
    get().loadProject(validateProject({ ...original, layers }))
    get().selectMany(['low', 'high'])
    const check = unchanged()
    expect(get().beginPreset(slots)).toBe(false)
    expect(get().presetEdit).toBeNull()
    check()
  }
})

it('keeps document commands, selection changes and file shortcuts out of a creation preview', () => {
  const check = unchanged()
  expect(get().beginPreset(slots)).toBe(true)
  const original = parent()
  expect(get().beginPreset(rows)).toBe(false)
  get().select('above')
  get().setTool('picker')
  get().setTool('text')
  expect(get().patch('above', { x: 90 })).toBe(false)
  expect(get().remove('above')).toBe(false)
  get().duplicate('above')
  for (const key of ['n', 'o', 'i', 's', 'e', 'a', 'd', 'g', 'c', 'x', 'v'])
    expect(press(key, true), key).toBe(true)
  for (const key of ['Delete', 'c', 'r', 't', 'i']) press(key)
  expect(files).not.toHaveBeenCalled()
  expect(get()).toMatchObject({ tool: 'select', cropDraft: null, privacy: null })
  expect(parent()).toBe(original)
  check()
})

it('does not enter a stale window, a non-parent or a locked or hidden parent', () => {
  loadPreset()
  const check = unchanged()
  for (const id of ['above', 'low', 'missing']) expect(get().editPreset(id)).toBe(false)
  expect(get().editPreset('mask', 'low')).toBe(false)
  expect(get().presetEdit).toBeNull()
  check()
  for (const flags of [{ locked: true }, { locked: false, visible: false }]) {
    expect(get().patch('mask', flags)).toBe(true)
    const stable = unchanged()
    expect(get().editPreset('mask')).toBe(false)
    expect(get().editPreset('mask', 'west')).toBe(false)
    expect(get().presetEdit).toBeNull()
    stable()
  }
})

it.each([{ locked: true }, { visible: false }])(
  'protects a blocked child from direct editing: %o',
  (flags) => {
    loadPreset(flags)
    const check = unchanged()
    expect(get().editPreset('mask', 'east')).toBe(true)
    expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: 'low' })).toBe(false)
    expect(get().updatePreset({ kind: 'layout', slots: rows })).toBe(false)
    expect(get().canUndo).toBe(false)
    get().selectPresetWindow('west', 'image')
    expect.soft(get().presetEdit?.windowId).toBe('east')
    get().exitPreset()
    get().select('above')
    expect(get().editPreset('mask', 'west')).toBe(false)
    expect(get().presetEdit).toBeNull()
    check()
  },
)

it('preserves the active crop, privacy or redaction gesture when asked to edit another object', () => {
  const original = loadPreset()
  get().previewAdjustments('above', { contrast: 50 })
  expect(get().project).not.toBe(original)
  expect(get().editPreset('mask')).toBe(false)
  expect(draftProject()).toBeNull()
  get().finishAdjustments(true)
  expect(get().project).toBe(original)
  get().beginCrop()
  expect(get().cropDraft).toBeTruthy()
  expect(get().editPreset('mask')).toBe(false)
  expect(get().cropDraft).toBeTruthy()
  get().cancelCrop()
  get().beginPrivacy()
  expect(get().privacy).toBeTruthy()
  expect(get().editPreset('mask', 'west')).toBe(false)
  expect(get().privacy).toBeTruthy()
  get().endPrivacy()
  get().setRedactionGesture(true)
  expect(get().editPreset('mask')).toBe(false)
  expect(get()).toMatchObject({
    selectedIds: ['above'],
    presetEdit: null,
    canUndo: false,
    dirty: false,
  })
})

it('edits the specified child while selecting only the parent and gives each picture change one undo step', () => {
  const before = loadPreset()
  expect(get().editPreset('mask', 'west')).toBe(true)
  expect(get()).toMatchObject({
    selectedIds: ['mask'],
    selectedId: 'mask',
    canUndo: false,
    dirty: false,
    presetEdit: { mode: 'edit', windowId: 'west', target: 'image' },
  })
  get().selectPresetWindow('unknown', 'window')
  expect(get().presetEdit).toMatchObject({ windowId: 'west', target: 'image' })
  const original = structuredClone(parent().preset.windows)
  expect(
    get().updatePreset({
      kind: 'picture',
      opacity: 0.5,
      flipY: true,
      adjustments: { saturation: 12 },
    }),
  ).toBe(true)
  const styled = get().project
  expect(styled.layers[2]).toEqual(parent())
  expect(parent().preset.windows[0].image).toMatchObject({
    ...original[0].image,
    opacity: 0.5,
    flipY: true,
    adjustments: { exposure: 25, saturation: 12 },
  })
  const styledImage = parent().preset.windows[0].image
  expect(
    get().updatePreset({
      kind: 'image',
      anchor: { x: 70, y: 80 },
      factor: 2,
      delta: { x: 7, y: -3 },
    }),
  ).toBe(true)
  const zoomed = get().project
  expect(parent().preset.windows[0]).toMatchObject({
    frame: slots[0].frame,
    image: { x: 77, y: 77, width: 320, height: 320 },
  })
  expect(get().updatePreset({ kind: 'fit' })).toBe(true)
  expect(parent().preset.windows[0].image).toEqual(styledImage)
  expect(parent().preset.windows[1]).toEqual(original[1])
  expect(before.layers[2].preset!.windows).toEqual(original)
  checkEditHistory(before, styled, zoomed, get().project)
})

it('nudges only the active image by one project pixel and restores it through in-session undo and redo', () => {
  loadPreset()
  expect(get().patch('mask', { width: 640, height: 320 })).toBe(true)
  const scaled = get().project
  expect(get().editPreset('mask', 'east')).toBe(true)
  expect(press('ArrowLeft')).toBe(true)
  const moved = get().project
  expect(moved.layers[2]).toMatchObject({ x: 160, y: 80, width: 640, height: 320 })
  expect(parent().preset.windows[1]).toMatchObject({ ...slots[1], image: { x: 239.5, y: 80 } })
  expect(press('z', true)).toBe(true)
  expect(get().project).toBe(scaled)
  expect(parent()).toEqual(scaled.layers[2])
  expect(press('y', true)).toBe(true)
  expect(get().project).toBe(moved)
  expect(parent()).toEqual(moved.layers[2])
  expect(get().presetEdit).toMatchObject({ mode: 'edit', windowId: 'east', target: 'image' })
})

it('keeps the active picture of a duplicate across relayout, undo and redo', () => {
  loadPreset()
  get().select('mask')
  get().duplicate('mask')
  const copy = get().project.layers.find((l) => l.id === get().selectedId)!
  const east = copy.preset!.windows[1]
  expect(get().editPreset(copy.id, east.id)).toBe(true)
  expect(get().updatePreset({ kind: 'layout', slots: rows })).toBe(true)
  const reassigned = slots.map((slot, i) => ({ ...slot, id: rows[1 - i].id }))
  expect(get().updatePreset({ kind: 'layout', slots: reassigned })).toBe(true)
  for (const step of [get().undo, get().undo, get().redo, get().redo]) {
    step()
    const active = parent().preset.windows.find((w) => w.id === get().presetEdit?.windowId)
    expect(active?.image.id).toBe(east.image.id)
    expect(get().presetEdit?.target).toBe('image')
  }
})

it('restores hidden covers in the preview or selected preset without changing their locks or originals', () => {
  expect(get().patchRedaction('redaction:low:cover', { visible: false })).toBe(true)
  const initial = get().project
  const check = unchanged()
  expect(get().beginPreset(slots)).toBe(true)
  expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: 'low' })).toBe(true)
  const flags = () => {
    const { windows, background } = parent().preset
    if (background.kind !== 'image') throw Error('missing background')
    return [windows[0].image, background.image].map((image) => image.redactions![0].layerState)
  }
  const hidden = { locked: true, hidden: true }
  const visible = { locked: true }
  expect(flags()).toEqual([hidden, hidden])
  get().selectPresetWindow('west', 'image')
  expect(get().showPresetRedactions()).toBe(true)
  expect(flags()).toEqual([visible, hidden])
  expect(get().showPresetRedactions()).toBe(false)
  check()
  expect(initial.layers[1].redactions![0].layerState).toEqual(hidden)
  const id = parent().id
  expect(get().applyPreset()).toBe(true)
  const applied = get().project
  expect(get().editPreset(id)).toBe(true)
  get().beginPresetGesture()
  expect(get().showPresetRedactions()).toBe(false)
  get().finishPresetGesture(true)
  expect(get().showPresetRedactions()).toBe(true)
  expect(flags()).toEqual([visible, visible])
  const safe = get().project
  expect(validateProject(safe)).toEqual(safe)
  get().undo()
  expect(get().project).toBe(applied)
  expect(flags()).toEqual([visible, hidden])
  get().exitPreset()
  get().patch(id, { locked: true })
  expect(get().showPresetRedactions()).toBe(false)
  get().undo()
  expect(get().showPresetRedactions()).toBe(true)
  expect(get().project).toEqual(safe)
  get().undo()
  get().undo()
  expect(get().project).toBe(initial)
})

it('clears hidden state while preserving a redaction lock', () => {
  const project = loadPreset()
  const preset = structuredClone(project.layers[2].preset!)
  const hidden: Redaction = {
    id: 'free',
    kind: 'rect',
    effect: 'solid',
    color: '#111111',
    strength: 8,
    brushSize: 16,
    rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
    layerState: { hidden: true },
  }
  const locked: Redaction = { ...hidden, id: 'locked', layerState: { hidden: true, locked: true } }
  const withHidden = {
    ...preset,
    windows: preset.windows.map((window, index) =>
      index === 0
        ? { ...window, image: { ...window.image, redactions: [hidden, locked] } }
        : window,
    ),
  }
  const shown = showPresetRedactions(withHidden)
  expect(shown.windows[0].image.redactions?.[0]).toMatchObject({ id: 'free' })
  expect(shown.windows[0].image.redactions?.[0]).not.toHaveProperty('layerState')
  expect(shown.windows[0].image.redactions?.[1]).toEqual({
    ...locked,
    layerState: { locked: true },
  })
})

const unlockImage = { kind: 'unlockBackground', target: 'image' } as const
const unlockCovers = { kind: 'unlockBackground', target: 'redactions' } as const
const replacements = [
  { kind: 'background', value: 'transparent' },
  { kind: 'background', value: 'solid', color: '#123456' },
  { kind: 'background', value: 'image', sourceId: 'above' },
] as const

function backgroundImage() {
  const { background } = parent().preset
  if (background.kind !== 'image') throw Error('预设缺少图片背景')
  return background.image
}

function rejectBackgroundChanges(...changes: PresetChange[]) {
  const check = unchanged()
  const edit = get().presetEdit
  const original = structuredClone(edit)
  for (const change of changes) {
    expect(get().updatePreset(change), JSON.stringify(change)).toBe(false)
    expect(get().presetEdit).toBe(edit)
    expect(edit).toEqual(original)
    check()
  }
}

it('resolves background sources by picture ID and preserves both the original and its cover', () => {
  const before = loadPreset()
  expect(get().editPreset('mask')).toBe(true)
  const steps = [before]
  for (const source of [parent().preset.windows[0].image, before.layers[3]]) {
    expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: source.id })).toBe(
      true,
    )
    const { background, windows } = parent().preset
    if (background.kind !== 'image') throw Error('预设缺少图片背景')
    expect(background.image.id).not.toBe(source.id)
    expect(background.image.assetId).toBe(source.assetId)
    if (source.redactions) {
      expect(background.image.redactions).not.toBe(source.redactions)
      expect(background.image.redactions).toEqual([
        { ...source.redactions[0], id: expect.any(String) },
      ])
      expect(background.image.redactions![0].id).not.toBe(source.redactions[0].id)
    }
    expect(windows).toEqual(before.layers[2].preset!.windows)
    expect(get().project.layers[3]).toBe(before.layers[3])
    expect(captureProject(get().project).files).toHaveLength(3)
    steps.push(get().project)
    if (source.redactions?.some((cover) => cover.layerState?.locked)) {
      expect(get().updatePreset(unlockCovers)).toBe(true)
      expect(backgroundImage().redactions![0].layerState).toBeUndefined()
      expect(source.redactions[0].layerState).toEqual({ locked: true })
      steps.push(get().project)
    }
  }
  expect(get().updatePreset({ kind: 'background', value: 'transparent' })).toBe(true)
  expect(parent().preset.background).toEqual({ kind: 'transparent' })
  checkEditHistory(...steps, get().project)
})

it('unlocks only the preview background copy and applies the entire preview in one step', () => {
  expect(get().patchRedaction('redaction:low:cover', { visible: false })).toBe(true)
  const source = get().project
  const original = structuredClone(source)
  const check = unchanged()
  expect(get().beginPreset(slots)).toBe(true)
  rejectBackgroundChanges(unlockImage, unlockCovers)
  expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: 'low' })).toBe(true)
  const copy = structuredClone(backgroundImage())
  const windows = structuredClone(parent().preset.windows)
  expect(copy.redactions![0].layerState).toEqual({ hidden: true, locked: true })
  rejectBackgroundChanges(unlockImage, ...replacements)
  expect(get().updatePreset(unlockCovers)).toBe(true)
  expect(backgroundImage()).toEqual({
    ...copy,
    redactions: [{ ...copy.redactions![0], layerState: { hidden: true } }],
  })
  rejectBackgroundChanges(unlockCovers)
  expect(parent().preset.windows).toEqual(windows)
  expect(source).toEqual(original)
  check()
  const preview = parent()
  expect(get().applyPreset()).toBe(true)
  const applied = get().project
  expect(applied.layers[2]).toEqual(preview)
  get().undo()
  expect(get().project).toBe(source)
  expect(get().project).toEqual(original)
  get().redo()
  expect(get().project).toBe(applied)
})

function loadLockedBackground(withCovers: boolean) {
  const saved = structuredClone(loadPreset({ locked: true }))
  const preset = saved.layers[2].preset!
  const image = structuredClone(preset.windows[0].image)
  image.id = 'background'
  const cover = image.redactions![0]
  if (withCovers) {
    image.redactions = [
      { ...cover, id: 'free', layerState: undefined },
      { ...cover, id: 'hidden', layerState: { hidden: true, locked: true } },
      cover,
    ]
  } else delete image.redactions
  saved.layers[2].preset = { ...preset, background: { kind: 'image', image } }
  const project = validateProject(saved)
  get().loadProject(project)
  expect(get().editPreset('mask')).toBe(true)
  return project
}

it('blocks every replacement of a locked background even without covers', () => {
  const saved = loadLockedBackground(false)
  rejectBackgroundChanges(...replacements, unlockCovers)
  expect(get().updatePreset(unlockImage)).toBe(true)
  expect(backgroundImage().locked).toBeFalsy()
  const unlocked = get().project
  rejectBackgroundChanges(unlockImage, unlockCovers)
  expect(get().updatePreset({ kind: 'background', value: 'solid', color: '#123456' })).toBe(true)
  rejectBackgroundChanges(unlockImage, unlockCovers)
  get().undo()
  expect(get().project).toBe(unlocked)
  get().undo()
  expect(get().project).toBe(saved)
  expect(backgroundImage().locked).toBe(true)
})

it('requires separate image and cover unlocks, preserving hidden flags, window locks and redo', () => {
  const saved = loadLockedBackground(true)
  const original = structuredClone(saved)
  const copy = structuredClone(backgroundImage())
  rejectBackgroundChanges(unlockCovers, ...replacements)
  expect(get().updatePreset(unlockImage)).toBe(true)
  const imageUnlocked = get().project
  expect(backgroundImage().locked).toBeFalsy()
  expect(backgroundImage().redactions).toEqual(copy.redactions)
  expect(parent().preset.windows).toEqual(original.layers[2].preset!.windows)
  expect(imageUnlocked.layers[2]).toEqual(parent())
  rejectBackgroundChanges(unlockImage, ...replacements)
  expect(get().updatePreset(unlockCovers)).toBe(true)
  const allUnlocked = get().project
  const [free, hidden, visible] = copy.redactions!
  expect(backgroundImage().redactions).toEqual([
    free,
    { ...hidden, layerState: { hidden: true } },
    { ...visible, layerState: undefined },
  ])
  expect(parent().preset.windows).toEqual(original.layers[2].preset!.windows)
  expect(allUnlocked.layers[2]).toEqual(parent())
  rejectBackgroundChanges(unlockImage, unlockCovers)
  expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: 'above' })).toBe(true)
  const replaced = get().project
  expect(backgroundImage().assetId).toBe(original.layers[3].assetId)
  expect(saved).toEqual(original)
  for (const step of [allUnlocked, imageUnlocked, saved]) {
    get().undo()
    expect(get().project).toBe(step)
    expect(parent()).toEqual(step.layers[2])
    if (step === imageUnlocked) {
      expect(backgroundImage().locked).toBeFalsy()
      expect(backgroundImage().redactions).toEqual(copy.redactions)
      rejectBackgroundChanges(...replacements)
    }
  }
  expect(get().canUndo).toBe(false)
  expect(draftProject()).toBeNull()
  for (const step of [imageUnlocked, allUnlocked, replaced]) {
    get().redo()
    expect(get().project).toBe(step)
    expect(parent()).toEqual(step.layers[2])
    expect(draftProject()).toBe(step)
  }
  expect(get().canRedo).toBe(false)
})

it('uses pointer-down deltas after collision and reprojects the window union without moving the background', () => {
  const before = loadPreset()
  expect(get().editPreset('mask')).toBe(true)
  get().selectPresetWindow('west', 'window')
  const initial = parent()
  const check = unchanged()
  expect(get().beginPresetGesture()).toBe(true)
  expect(get().presetGesture).toBe(initial)
  get().previewPresetGesture(move(500))
  expect(parent().preset.windows[0].frame.right).toBe(160)
  expect(get().beginPresetGesture()).toBe(false)
  expect(get().updatePreset({ kind: 'picture', opacity: 0.9 })).toBe(false)
  get().selectPresetWindow('east', 'image')
  expect(get().presetEdit).toMatchObject({ windowId: 'west', target: 'window' })
  get().previewPresetGesture(move(-10, -5))
  expect(get().presetGesture).toBe(initial)
  expect(parent()).toMatchObject({ x: 155, y: 77.5, width: 330, height: 165 })
  expect(parent().preset.windows[0]).toMatchObject({
    frame: { left: -10, top: -5, right: 130, bottom: 155 },
    image: { x: 60, y: 75 },
  })
  expect(parent().preset.windows[1]).toEqual(initial.preset.windows[1])
  expect(parent().preset.backgroundFrame).toEqual(initial.preset.backgroundFrame)
  check()
  const preview = parent()
  get().finishPresetGesture()
  const moved = get().project
  expect(get().presetGesture).toBeNull()
  expect(moved.layers[2]).toEqual(preview)
  expect(get().updatePreset({ kind: 'window', handle: 'nw', delta: { x: 30, y: 10 } })).toBe(true)
  expect(parent()).toMatchObject({ x: 170, y: 80, width: 300, height: 160 })
  expect(parent().preset.windows[0].image).toEqual(preview.preset.windows[0].image)
  expect(parent().preset.backgroundFrame).toEqual(initial.preset.backgroundFrame)
  checkEditHistory(before, moved, get().project)
})

it.each(['create', 'edit'])(
  'Esc cancels the image gesture before exiting %s and ignores a late release',
  (mode) => {
    if (mode === 'create') expect(get().beginPreset(slots)).toBe(true)
    else {
      loadPreset()
      expect(get().editPreset('mask', 'east')).toBe(true)
    }
    get().selectPresetWindow('east', 'image')
    const check = unchanged()
    const original = parent()
    expect(get().beginPresetGesture()).toBe(true)
    const anchor = { x: 220, y: 60 }
    get().previewPresetGesture({ kind: 'image', anchor, factor: 1.25 })
    get().previewPresetGesture({ kind: 'image', anchor, factor: 2, delta: { x: 5, y: -5 } })
    expect(get().applyPreset()).toBe(false)
    expect(parent().preset.windows[1]).toMatchObject({
      frame: slots[1].frame,
      image: { x: 265, y: 95, width: 320, height: 320 },
    })
    check()
    expect(press('Escape')).toBe(true)
    expect(get().presetGesture).toBeNull()
    expect(parent()).toBe(original)
    press('Escape', false, true)
    get().finishPresetGesture()
    expect(get().presetEdit?.mode).toBe(mode)
    expect(press('Escape')).toBe(true)
    expect(get().presetEdit).toBeNull()
    check()
  },
)

it('keeps the last valid snapshot and redo on invalid changes and a drag back to its origin', () => {
  loadPreset()
  expect(get().patch('middle', { x: 27 })).toBe(true)
  const redo = get().project
  get().undo()
  expect(get().editPreset('mask')).toBe(true)
  const original = parent()
  const check = unchanged()
  const invalid: PresetChange[] = [
    { kind: 'background', value: 'image', sourceId: 'middle' },
    { kind: 'background', value: 'image', sourceId: 'missing' },
    { kind: 'background', value: 'solid', color: 'blue' },
    { kind: 'layout', slots: [slots[0], slots[0]] },
    { kind: 'image', anchor: { x: 0, y: 0 }, factor: NaN },
    { kind: 'picture', opacity: -0.1 },
    { kind: 'picture', adjustments: { temperature: NaN } },
    move(Infinity),
  ]
  for (const change of invalid) {
    expect(get().updatePreset(change)).toBe(false)
    expect(parent()).toBe(original)
    check()
  }
  for (const end of [0, NaN]) {
    expect(get().beginPresetGesture()).toBe(true)
    get().previewPresetGesture(move(-20))
    expect(parent()).not.toBe(original)
    get().previewPresetGesture(move(end))
    get().finishPresetGesture()
    expect(parent()).toEqual(original)
    check()
  }
  get().exitPreset()
  get().redo()
  expect(get().project).toBe(redo)
})

it('discards stale gesture callbacks on a document replacement with the same parent ID', () => {
  const source = loadPreset()
  expect(get().editPreset('mask')).toBe(true)
  expect(get().beginPresetGesture()).toBe(true)
  get().previewPresetGesture(move(-19))
  const replacement = structuredClone(source)
  get().loadProject(replacement)
  expect(get()).toMatchObject({ presetEdit: null, presetGesture: null, selectedIds: [] })
  const check = unchanged()
  get().previewPresetGesture(move(-20))
  get().finishPresetGesture()
  expect(get().applyPreset()).toBe(false)
  check()
})

it.each(['create', 'edit', 'gesture'])(
  'refuses a %s transaction over the simulated 4 MiB limit without losing redo',
  (mode) => {
    const source = structuredClone(mode === 'create' ? get().project : loadPreset())
    const bytes = () => measureManifest(captureProject(source)).size.manifestBytes
    source.layers[0].name += 'x'.repeat(MAX_MANIFEST_BYTES - bytes())
    expect(bytes()).toBe(MAX_MANIFEST_BYTES)
    get().loadProject(source)
    get().selectMany(mode === 'create' ? ['high', 'low'] : ['mask'])
    expect(get().patch('middle', { x: 21 })).toBe(true)
    const redo = get().project
    get().undo()
    const check = unchanged()
    if (mode === 'create') {
      expect(get().beginPreset(slots)).toBe(true)
      const preview = parent()
      expect(get().applyPreset()).toBe(false)
      expect(parent()).toBe(preview)
    } else {
      expect(get().editPreset('mask')).toBe(true)
      const original = parent()
      if (mode === 'edit') {
        expect(get().updatePreset({ kind: 'background', value: 'image', sourceId: 'above' })).toBe(
          false,
        )
      } else {
        expect(get().beginPresetGesture()).toBe(true)
        get().previewPresetGesture(move(-12.125))
        expect(parent()).not.toBe(original)
        get().finishPresetGesture()
        expect(get().presetGesture).toBeNull()
      }
      expect(parent()).toBe(original)
    }
    expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/清单条目大小/))
    check()
    get().exitPreset()
    get().redo()
    expect(get().project).toBe(redo)
  },
)
