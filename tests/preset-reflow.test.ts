import { PNG } from 'pngjs'
import { beforeEach, expect, it, vi } from 'vitest'
import { collect, importLayer } from '../src/assets'
import { createPresetDraft, detachPresetImage, presetGeometry } from '../src/core/preset'
import { layoutWindows, presetLayers } from '../src/core/presetEdit'
import { draftProject, onEditError, retainedIds, useEditor } from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type {
  Layer,
  PresetMask,
  PresetParent,
  PresetWindow,
  Project,
  Redaction,
} from '../src/model'
import { captureProject, encodeProject, prepareProject } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { measureManifest } from '../src/project/pack'
import { validateProject } from '../src/project/schema'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const errors = vi.fn()
const remove = (...removeWindowIds: string[]) => ({ removeWindowIds, addLayerIds: [] })
const add = (...addLayerIds: string[]) => ({ addLayerIds, removeWindowIds: [] })
const edit = () => get().presetEdit!
const preview = () => presetLayers(get().project.layers, edit())
const ids = (layers: readonly Layer[]) => layers.map((l) => l.id)
const children = (parent: PresetParent) => parent.preset.windows.map((w) => w.image)

beforeEach(() => {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  errors.mockClear()
  const stop = onEditError(errors)
  return () => {
    stop()
    get().reset()
    collect(new Set())
    vi.unstubAllGlobals()
  }
})

function columns(count: number, width = 240, height = 120) {
  const edge = (i: number) => Math.round((width * i) / count)
  return Array.from({ length: count }, (_, i) => ({
    id: `slot${i}`,
    frame: { left: edge(i), right: edge(i + 1), top: 0, bottom: height },
  }))
}

async function photo(id: string, blue: number): Promise<PresetWindow['image']> {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([10, 80, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${id}.png`, { type: 'image/png' })
  const layer = await importLayer(file, get().project, 0)
  return { ...layer, id, assetId: layer.assetId!, width: 30, height: 60 }
}

function cover(): Redaction {
  return {
    id: 'cover',
    kind: 'brush',
    points: [{ x: 0.25, y: 0.75 }],
    effect: 'solid',
    color: '#112233',
    brushSize: 12,
    strength: 10,
    layerState: { hidden: true, locked: true },
  }
}

async function fixture() {
  const low = await photo('low', 10)
  const high = await photo('high', 20)
  high.rotation = 720
  high.redactions = [cover()]
  const background = await photo('background', 30)
  background.locked = true
  background.redactions = [cover()]
  const a: PresetWindow['image'] = {
    ...(await photo('a', 40)),
    x: 35,
    y: 45,
    width: 40,
    opacity: 0.8,
    flipX: true,
    adjustments: { exposure: 35 },
    crop: { x: 0.125, y: 0, width: 0.5, height: 0.5 },
    mask: 'ellipse',
    innerX: 0.25,
    innerY: -0.25,
    innerZoom: 1.5,
    redactions: [cover()],
  }
  const b = { ...low, id: 'b', x: 112, y: 38, width: 80, height: 40, redactions: [cover()] }
  const c = { ...low, id: 'c', x: 165, y: 45, width: 70, height: 100 }
  const d = { ...low, id: 'd', x: 225, y: 45 }
  // The windows have moved since creation. Relayout uses the original background
  // in parent-local space, not the current union or the project dimensions.
  const preset: PresetMask = {
    x: 20,
    y: 16,
    scale: 1.5,
    backgroundFrame: { left: -20, top: 10, right: 220, bottom: 130 },
    background: { kind: 'image', image: background },
    windows: [a, b, c, d].map((image, i) => ({
      id: `w${image.id}`,
      frame: { left: 20 + 60 * i, right: 70 + 60 * i + (i === 1 ? 10 : 0), top: 5, bottom: 85 },
      image,
    })),
  }
  const parent: PresetParent = {
    id: 'parent',
    name: '预设',
    opacity: 0.5,
    visible: true,
    preset,
    ...presetGeometry(preset),
  }
  const below = { ...makeMarker(defaultMarker, 1, { x: 20, y: 30 }), id: 'below' }
  const above = { ...below, id: 'above' }
  const layers = [low, below, parent, above, high]
  const project = validateProject({ version: 3, width: 640, height: 480, layers })
  return { project, parent, low, high, a, b, c, d, below, above }
}

function start(project: Project, windowId = 'wa') {
  validateProject(project)
  get().loadProject(project)
  expect(get().editPreset('parent', windowId)).toBe(true)
}

function expectParent(parent: PresetParent) {
  expect(edit().parent).toMatchObject({
    id: parent.id,
    name: parent.name,
    visible: true,
    opacity: 0.5,
    preset: {
      x: 20,
      y: 16,
      scale: 1.5,
      backgroundFrame: parent.preset.backgroundFrame,
      background: parent.preset.background,
    },
  })
}

function expectReleasedA(layer: Layer) {
  // The cropped centre projects to (87.5,61); mirroring and uncropping
  // recover the source centre without stripping its hidden, locked cover.
  expect(layer).toMatchObject({
    id: 'a',
    x: 65,
    y: 128.5,
    width: 180,
    height: 270,
    opacity: 0.4,
    flipX: true,
    adjustments: { exposure: 35 },
    redactions: [cover()],
  })
  for (const key of ['mask', 'innerZoom', 'innerX', 'innerY', 'crop', 'preset'] as const)
    expect(layer[key]).toBeUndefined()
}

function oneStep(command: () => boolean, mode: 'reflow' | 'picture') {
  const source = get().project
  const previous = structuredClone(source)
  const updates = vi.fn()
  const stop = useEditor.subscribe(updates)
  try {
    expect(command()).toBe(true)
  } finally {
    stop()
  }
  expect(updates).toHaveBeenCalledTimes(1)
  const result = get().project
  expect(validateProject(result).version).toBe(3)
  expect(draftProject()).toBe(result)
  const selection = { selectedIds: ['parent'], selectedId: 'parent' }
  expect(get()).toMatchObject({ ...selection, canUndo: true, canRedo: false, dirty: true })
  if (mode === 'reflow') expect(get().presetEdit).toBeNull()
  else expect(edit()).toMatchObject({ mode: 'edit', parent: result.layers.find((l) => l.preset) })
  get().undo()
  expect(get().project).toBe(source)
  expect(source).toEqual(previous)
  expect(draftProject()).toBeNull()
  expect(get()).toMatchObject({ ...selection, canUndo: false, canRedo: true, dirty: false })
  get().redo()
  expect(get().project).toBe(result)
  expect(get()).toMatchObject({ ...selection, canRedo: false })
  expect(errors).not.toHaveBeenCalled()
  return result
}

it('releases removed images in window order below the parent and applies the exact preview', async () => {
  const { project, parent, c } = await fixture()
  start(project, 'wd')
  const original = structuredClone(project)
  const assets = retainedIds()
  expect(get().beginPresetReflow(remove('wc', 'wa'), columns(2))).toBe(true)
  expect(edit().mode).toBe('create')
  expect(edit().reflow).toBeTruthy()
  expectParent(parent)
  const { windows } = edit().parent.preset
  expect(ids(children(edit().parent))).toEqual(['b', 'd'])
  expect(edit().windowId).toBe(windows[1].id)
  expect(windows.map((w) => w.frame)).toEqual([
    { left: -20, top: 10, right: 100, bottom: 130 },
    { left: 100, top: 10, right: 220, bottom: 130 },
  ])
  const layers = preview()
  expect(ids(layers)).toEqual(['low', 'below', 'a', 'c', 'parent', 'above', 'high'])
  expectReleasedA(layers[2])
  expect(layers[3]).toEqual({ ...c, x: 267.5, y: 83.5, width: 105, height: 150, opacity: 0.5 })
  expect(get().project).toBe(project)
  expect(project).toEqual(original)
  expect(get()).toMatchObject({ canUndo: false, dirty: false, selectedIds: ['parent'] })
  expect(draftProject()).toBeNull()
  expect(retainedIds()).toEqual(assets)
  expect(oneStep(get().applyPreset, 'reflow').layers).toEqual(layers)
})

it('consumes new sources in stack order across the parent and preserves reflow through relayout', async () => {
  const { project, parent, high } = await fixture()
  start(project, 'wb')
  expect(get().beginPresetReflow(add('high', 'low'), columns(6))).toBe(true)
  expect(ids(preview())).toEqual(['below', 'parent', 'above'])
  const slots = columns(6).reverse()
  expect(get().updatePreset({ kind: 'layout', slots })).toBe(true)
  expectParent(parent)
  const images = children(edit().parent)
  expect(ids(images)).toEqual(['a', 'b', 'c', 'd', 'low', 'high'])
  expect(images[5]).toEqual({ ...high, x: 0, y: 70, width: 60, height: 120, rotation: 0 })
  const layers = preview()
  expect(ids(layers)).toEqual(['below', 'parent', 'above'])
  expect(get().project).toBe(project)
  const result = oneStep(get().applyPreset, 'reflow')
  expect(result.layers).toEqual(layers)
  const opened = await prepareProject(await encodeProject(result), 'editor')
  opened.publishAssets.discard()
  expect(opened.project).toEqual(result)
})

it('checks crop restoration at the actual parent scale when adding and rearranging pictures', async () => {
  const images = [await photo('a', 10), await photo('b', 20)]
  const preset: PresetMask = {
    ...createPresetDraft(images, columns(2, 300, 100)),
    scale: 0.05,
    background: { kind: 'transparent' },
  }
  const parent = {
    id: 'parent',
    name: '预设',
    visible: true,
    opacity: 1,
    preset,
    ...presetGeometry(preset),
  }
  const extra = {
    ...(await photo('extra', 30)),
    width: 100,
    height: 100,
    crop: { x: 0, y: 0, width: 1e-8, height: 1 },
  }
  const slots = columns(3, 300, 100)
  expect(() => createPresetDraft([...images, extra], slots)).toThrow(/超出预设范围/)
  const wider = [...images, { ...extra, crop: { ...extra.crop, width: 2e-7 } }]
  expect(() => createPresetDraft(wider, slots)).not.toThrow()
  expect(() => layoutWindows({ ...preset, scale: 3 }, wider, slots)).toThrow(/超出预设范围/)
  start({ version: 3, width: 300, height: 100, layers: [parent, extra] }, 'slot0')
  expect(get().beginPresetReflow(add('extra'), slots)).toBe(true)
  const restored = { id: 'extra', width: 500_000_000 }
  expect(detachPresetImage(edit().parent.preset, 'slot2')).toMatchObject(restored)
  expect(get().updatePreset({ kind: 'layout', slots: [...slots].reverse() })).toBe(true)
  const result = oneStep(get().applyPreset, 'reflow')
  expect(detachPresetImage(result.layers[0].preset!, 'slot0')).toMatchObject(restored)
})

it('cancels a gesture then a reflow, recovering the previous active image and redo branch', async () => {
  const { project } = await fixture()
  start(project, 'wc')
  expect(get().updatePreset({ kind: 'picture', opacity: 0.25 })).toBe(true)
  const redo = get().project
  get().undo()
  const original = structuredClone(edit())
  expect(get().beginPresetReflow(remove('wc'), columns(3))).toBe(true)
  const before = structuredClone(edit())
  expect(before.parent.preset.windows.some((w) => w.id === before.windowId)).toBe(true)
  expect(get().beginPresetGesture()).toBe(true)
  get().previewPresetGesture({ kind: 'image', anchor: { x: 0, y: 0 }, factor: 1.5 })
  expect(get().applyPreset()).toBe(false)
  get().exitPreset()
  expect(edit()).toEqual(before)
  expect(get().updatePreset({ kind: 'picture', flipY: true })).toBe(true)
  get().undo()
  get().redo()
  expect(edit().mode).toBe('create')
  expect(get().project).toBe(project)
  expect(draftProject()).toBeNull()
  get().exitPreset()
  expect(edit()).toEqual(original)
  expect(get()).toMatchObject({ canUndo: false, canRedo: true, dirty: false })
  get().redo()
  expect(get().project).toBe(redo)
})

it('replaces from above the parent, releases the old image and refits only the target', async () => {
  const { project, parent, high } = await fixture()
  start(project)
  const result = oneStep(
    () => get().changePresetPicture({ kind: 'replace', sourceLayerId: 'high' }),
    'picture',
  )
  expect(ids(result.layers)).toEqual(['low', 'below', 'a', 'parent', 'above'])
  expectReleasedA(result.layers[2])
  expectParent(parent)
  const { windows } = edit().parent.preset
  expect(windows[0]).toEqual({
    ...parent.preset.windows[0],
    image: { ...high, x: 45, y: 45, width: 50, height: 100, rotation: 0 },
  })
  expect(windows.slice(1)).toEqual(parent.preset.windows.slice(1))
})

it('swaps identities between unequal windows, fits both and leaves the stack intact', async () => {
  const { project, parent, a, b } = await fixture()
  start(project)
  const result = oneStep(
    () => get().changePresetPicture({ kind: 'swap', sourceWindowId: 'wb' }),
    'picture',
  )
  expect(ids(result.layers)).toEqual(ids(project.layers))
  expectParent(parent)
  const [first, second, ...other] = parent.preset.windows
  expect(edit().parent.preset.windows).toEqual([
    { ...first, image: { ...b, x: 45, y: 45, width: 160, height: 80 } },
    { ...second, image: { ...a, x: 110, y: 45, width: 60, height: 90 } },
    ...other,
  ])
})

it('reuses original pixels with fresh picture and cover IDs and independently editable covers', async () => {
  const { project, parent, b } = await fixture()
  start(project)
  const result = oneStep(
    () => get().changePresetPicture({ kind: 'reuse', sourceWindowId: 'wb' }),
    'picture',
  )
  expect(ids(result.layers)).toEqual(['low', 'below', 'a', 'parent', 'above', 'high'])
  expectReleasedA(result.layers[2])
  expectParent(parent)
  const [copy, source] = children(edit().parent)
  expect(source).toEqual(b)
  expect(copy.id).not.toBe(b.id)
  const region = copy.redactions![0]
  expect(region.id).not.toBe(b.redactions[0].id)
  expect(region).toEqual({ ...cover(), id: region.id })
  expect(region).not.toBe(source.redactions![0])
  expect(copy).toMatchObject({ assetId: b.assetId, x: 45, y: 45, width: 160, height: 80 })
  get().selectPresetWindow('wa', 'image')
  expect(get().showPresetRedactions(false)).toBe(true)
  const [shown, unchanged] = children(edit().parent)
  expect(shown.redactions![0].layerState).toEqual({ locked: true })
  expect(unchanged.redactions).toEqual([cover()])
})

function reject(command: () => boolean) {
  const before = get()
  const draft = draftProject()
  expect(command()).toBe(false)
  expect(get()).toBe(before)
  expect(draftProject()).toBe(draft)
}

it('blocks structural changes outside formal editing, in either preview and during a gesture', async () => {
  const { project } = await fixture()
  function blocked() {
    reject(() => get().beginPresetReflow(remove('wc'), columns(3)))
    reject(() => get().changePresetPicture({ kind: 'replace', sourceLayerId: 'high' }))
    reject(() => get().changePresetPicture({ kind: 'reuse', sourceWindowId: 'wb' }))
    reject(() => get().changePresetPicture({ kind: 'swap', sourceWindowId: 'wb' }))
  }
  get().loadProject(project)
  get().select('parent')
  blocked()
  get().selectMany(['high', 'low'])
  expect(get().beginPreset(columns(2))).toBe(true)
  blocked()
  get().exitPreset()
  expect(get().editPreset('parent', 'wa')).toBe(true)
  expect(get().beginPresetGesture()).toBe(true)
  blocked()
  get().finishPresetGesture(true)
  expect(get().beginPresetReflow(remove('wc'), columns(3))).toBe(true)
  blocked()
  expect(get().project).toBe(project)
})

it('rejects no-op, mixed, duplicate, missing, undersized and mismatched reflow inputs', async () => {
  const { project } = await fixture()
  start(project)
  for (const [change, count] of [
    [add(), 4],
    [{ removeWindowIds: ['wa'], addLayerIds: ['low'] }, 4],
    [remove('wa', 'wa'), 3],
    [remove('wa', 'unknown'), 3],
    [remove('a'), 3],
    [remove('wa', 'wb', 'wc'), 1],
    [add('low', 'low'), 5],
    [add('low', 'unknown'), 5],
    [add('high'), 4],
    [remove('wa'), 4],
  ] as const) {
    reject(() => get().beginPresetReflow(change, columns(count)))
  }
  const [a, b, c] = columns(3)
  reject(() => get().beginPresetReflow(remove('wd'), [a, b, { ...c, frame: b.frame }]))
  reject(() => get().beginPresetReflow(remove('wd'), [a, b, { ...c, id: b.id }]))
  for (const sourceWindowId of ['wa', 'missing', 'b', 'high']) {
    for (const kind of ['swap', 'reuse'] as const)
      reject(() => get().changePresetPicture({ kind, sourceWindowId }))
  }
})

it('accepts 100 pictures, rejects 101 and snapshots source IDs and slots for the preview', async () => {
  const { project, low, parent } = await fixture()
  parent.name = '多图预设 · 4 张 副本'
  const more = Array.from({ length: 97 }, (_, i) => ({ ...low, id: `extra${i}` }))
  project.layers.push(...more)
  start(project)
  reject(() => get().beginPresetReflow(add(...ids(more)), columns(101)))
  const change = add(...ids(more.slice(0, 96)).reverse())
  const slots = columns(100)
  expect(get().beginPresetReflow(change, slots)).toBe(true)
  const original = structuredClone(preview())
  change.addLayerIds.splice(0, 1, 'high')
  slots[0].frame.left = -500
  expect(preview()).toEqual(original)
  expect(ids(preview())).toEqual(['low', 'below', 'parent', 'above', 'high', 'extra96'])
  expect(edit().parent.name).toBe('多图预设 · 100 张 副本')
  expect(ids(children(edit().parent))).toEqual(['a', 'b', 'c', 'd', ...ids(more.slice(0, 96))])
  expect(get().applyPreset()).toBe(true)
  expect(get().project.layers).toEqual(original)
})

it.each(['hidden', 'locked'])(
  'rejects a %s child even when it would be removed, and prevents swap or reuse from it',
  async (state) => {
    const { project, b } = await fixture()
    if (state === 'hidden') b.visible = false
    else b.locked = true
    start(project)
    reject(() => get().beginPresetReflow(remove('wb'), columns(3)))
    reject(() => get().beginPresetReflow(remove('wc'), columns(3)))
    reject(() => get().beginPresetReflow(add('low'), columns(5)))
    reject(() => get().changePresetPicture({ kind: 'swap', sourceWindowId: 'wb' }))
    reject(() => get().changePresetPicture({ kind: 'reuse', sourceWindowId: 'wb' }))
  },
)

it('rejects invalid outside sources for both addition and replacement without partial consumption', async () => {
  const { project, high } = await fixture()
  project.layers.push(
    { ...high, id: 'hidden', visible: false },
    { ...high, id: 'locked', locked: true },
    { ...high, id: 'grouped', groupId: 'group' },
    { ...high, id: 'extreme', crop: { x: 0, y: 0, width: 1e-12, height: 1 } },
  )
  start(project)
  for (const sourceLayerId of [
    'hidden',
    'locked',
    'grouped',
    'extreme',
    'above',
    'parent',
    'b',
    'background',
    'missing',
  ]) {
    reject(() => get().beginPresetReflow(add('low', sourceLayerId), columns(6)))
    reject(() => get().changePresetPicture({ kind: 'replace', sourceLayerId }))
  }
  expect(get().project).toBe(project)
})

it.each(['reflow', 'reuse'])(
  'preserves the current edit, selection and redo when %s exceeds the 4 MiB manifest limit',
  async (mode) => {
    const { project, below } = await fixture()
    const bytes = () => measureManifest(captureProject(project)).size.manifestBytes
    below.name += 'x'.repeat(MAX_MANIFEST_BYTES - bytes())
    expect(bytes()).toBe(MAX_MANIFEST_BYTES)
    get().loadProject(project)
    expect(get().patch(below.id, { x: 21 })).toBe(true)
    const redo = get().project
    get().undo()
    expect(get().editPreset('parent', 'wa')).toBe(true)
    const previous = edit()
    if (mode === 'reflow') {
      expect(get().beginPresetReflow(add('high', 'low'), columns(6))).toBe(true)
      reject(get().applyPreset)
      get().exitPreset()
    } else {
      reject(() => get().changePresetPicture({ kind: 'reuse', sourceWindowId: 'wb' }))
    }
    expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/清单条目大小/))
    expect(get().project).toBe(project)
    expect(edit()).toEqual(previous)
    expect(get()).toMatchObject({ selectedIds: ['parent'], canUndo: false, canRedo: true })
    get().redo()
    expect(get().project).toBe(redo)
  },
)
