import { PNG } from 'pngjs'
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { collect, getAsset, importLayer } from '../src/assets'
import {
  draftProject,
  onAssetReferencesChanged,
  onEditError,
  retainedIds,
  useEditor,
} from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, PresetWindow, Project, Redaction } from '../src/model'
import { attachClipboard, clipboardAssetIds } from '../src/native/clipboard'
import { captureProject } from '../src/project'
import { MAX_LAYERS, validateProject } from '../src/project/schema'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const marker = (number: number) => makeMarker(defaultMarker, number, { x: 20, y: 30 })
const ordinary = (): Project => ({ version: 2, width: 640, height: 480, layers: [marker(2)] })

const fields = new Map<string, string>()
const errors = vi.fn()
beforeEach(() => {
  fields.clear()
  errors.mockClear()
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  // As in main.tsx, replacing the clipboard can release files without a store update.
  const sweep = () => collect(new Set([...retainedIds(), ...clipboardAssetIds()]))
  const unsubscribe = onAssetReferencesChanged(sweep)
  const stopErrors = onEditError(errors)
  const detach = attachClipboard(vi.fn(), () => false, vi.fn(), sweep)
  return () => {
    detach()
    stopErrors()
    unsubscribe()
    get().reset()
    collect(new Set())
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

function send(type: 'copy' | 'cut' | 'paste') {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, {
    clipboardData: {
      files: [],
      getData: (key: string) => fields.get(key) ?? '',
      setData: fields.set.bind(fields),
      clearData: fields.delete.bind(fields),
    },
  })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
}

async function original(blue: number) {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([20, 40, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${blue}.png`, {
    type: 'image/png',
  })
  const layer = await importLayer(file, ordinary(), 0)
  return getAsset(layer.assetId!)
}

async function load(locked: 'window' | 'background' | 'none' = 'background') {
  const photo = await original(80)
  const background = await original(160)
  function picture(id: string, assetId: string, x: number): PresetWindow['image'] {
    const region: Redaction = {
      id: 'cover',
      kind: 'brush',
      points: [{ x: 0.3, y: 0.7 }],
      brushSize: 12,
      strength: 16,
      color: '#112233',
      effect: 'solid',
    }
    if (id === locked) region.layerState = { locked: true }
    if (id === 'right') region.layerState = { hidden: true }
    return {
      id,
      name: id,
      assetId,
      x,
      y: 50,
      width: 200,
      height: 200,
      rotation: 0,
      visible: true,
      opacity: 1,
      redactions: [region],
    }
  }
  const parent: Layer = {
    id: 'mask',
    name: '双窗',
    x: 110,
    y: 70,
    width: 200,
    height: 100,
    visible: true,
    opacity: 1,
    rotation: 0,
    preset: {
      x: 10,
      y: 20,
      scale: 1,
      backgroundFrame: { left: 0, top: 0, right: 200, bottom: 100 },
      background: { kind: 'image', image: picture('background', background.id, 100) },
      windows: [
        {
          id: 'a',
          frame: { left: 0, top: 0, right: 100, bottom: 100 },
          image: picture('window', photo.id, 50),
        },
        {
          id: 'b',
          frame: { left: 100, top: 0, right: 200, bottom: 100 },
          image: picture('right', photo.id, 150),
        },
      ],
    },
  }
  const other = marker(1)
  const source = validateProject({ version: 3, width: 320, height: 240, layers: [parent, other] })
  get().loadProject(source)
  get().select(parent.id)
  return { source, parent, other, photo, background }
}

function pictures(layer: Layer) {
  const { background, windows } = layer.preset!
  if (background.kind !== 'image') throw Error('预设缺少背景原图')
  return [background.image, ...windows.map((w) => w.image)]
}

function expectCopy(parent: Layer, copy: Layer) {
  expect(copy.id).not.toBe(parent.id)
  expect(copy).toMatchObject({ x: 134, y: 94, preset: { x: 34, y: 44 } })
  const originals = pictures(parent)
  const copies = pictures(copy)
  expect(copies).toHaveLength(3)
  for (const [i, image] of copies.entries()) {
    const original = originals[i]
    expect(image.id).not.toBe(original.id)
    expect(image.redactions![0].id).not.toBe('cover')
    expect(image.redactions).not.toBe(original.redactions)
    expect(image).toEqual({
      ...original,
      id: expect.any(String),
      redactions: [{ ...original.redactions![0], id: expect.any(String) }],
    })
  }
}

it('duplicates a preset and a sibling in stack order, restoring the original selection on undo', async () => {
  const { parent, other, source, photo, background } = await load('window')
  const selectedIds = [other.id, parent.id]
  get().selectMany(selectedIds)
  get().duplicate(parent.id)
  expect(errors).not.toHaveBeenCalled()
  const duplicated = get().project
  expect(duplicated.layers).toHaveLength(4)
  const [, , copy, sibling] = duplicated.layers
  expectCopy(parent, copy)
  expect(sibling.marker).toEqual(other.marker)
  expect(get()).toMatchObject({ selectedIds: [copy.id, sibling.id], selectedId: sibling.id })
  expect(retainedIds()).toEqual(new Set([background.id, photo.id]))
  get().undo()
  expect(get().project).toBe(source)
  expect(get()).toMatchObject({ selectedIds, selectedId: parent.id, canUndo: false, dirty: false })
  get().redo()
  expect(get().project).toBe(duplicated)
  expect(get()).toMatchObject({ selectedIds: [copy.id, sibling.id], canRedo: false })
})

it('pastes a mixed V3 batch and releases clipboard-only files when a new copy replaces it', async () => {
  const { parent, other, source, photo, background } = await load()
  const selectedIds = [other.id, parent.id]
  get().selectMany(selectedIds)
  send('copy')
  send('paste')
  expect(errors).not.toHaveBeenCalled()
  const pasted = get().project
  const [, , copy, sibling] = pasted.layers
  expectCopy(parent, copy)
  expect(get()).toMatchObject({ selectedIds: [copy.id, sibling.id], selectedId: sibling.id })
  get().undo()
  expect(get().project).toBe(source)
  expect(get()).toMatchObject({ selectedIds, canUndo: false })
  get().redo()
  expect(get().project).toBe(pasted)

  const target = ordinary()
  get().loadProject(target)
  get().select(target.layers[0].id)
  expect(retainedIds().size).toBe(0)
  for (const asset of [background, photo]) expect(getAsset(asset.id)).toBe(asset)
  const before = get()
  send('copy')
  expect(get()).toBe(before)
  expect(clipboardAssetIds()).toEqual([])
  for (const asset of [background, photo])
    expect(() => getAsset(asset.id)).toThrow('找不到图片素材')
})

it('pastes a preset into V2 in one V3 transaction and pins both files through redo', async () => {
  const { parent, photo, background } = await load()
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  const target = ordinary()
  const id = target.layers[0].id
  const before = get()
  send('copy')
  expect(get()).toBe(before)
  expect(clipboardAssetIds()).toEqual([background.id, photo.id])
  fields.delete('application/x-pixel-studio-layers')
  get().loadProject(target)
  get().select(id)
  expect(retainedIds().size).toBe(0)
  expect(getAsset(background.id)).toBe(background)
  expect(getAsset(photo.id)).toBe(photo)

  const updates = vi.fn()
  onTestFinished(useEditor.subscribe(updates))
  send('paste')
  expect(errors).not.toHaveBeenCalled()
  expect(updates).toHaveBeenCalledTimes(1)
  const pasted = get().project
  expect(pasted.version).toBe(3)
  expect(pasted.layers).toHaveLength(2)
  expect(pasted.layers[0]).toBe(target.layers[0])
  const copy = pasted.layers[1]
  expectCopy(parent, copy)
  expect(get()).toMatchObject({ selectedIds: [copy.id], selectedId: copy.id, dirty: true })
  expect(draftProject()).toBe(pasted)
  expect(captureProject(pasted).files.map((f) => f.id)).toEqual([background.id, photo.id])
  get().undo()
  expect(get().project).toBe(target)
  expect(get()).toMatchObject({ selectedIds: [id], canUndo: false, canRedo: true, dirty: false })
  expect(draftProject()).toBeNull()

  send('copy')
  expect(clipboardAssetIds()).toEqual([])
  expect(retainedIds()).toEqual(new Set([photo.id, background.id]))
  get().redo()
  expect(get().project).toBe(pasted)
  expect(get()).toMatchObject({ selectedIds: [copy.id], selectedId: copy.id, canRedo: false })
  get().undo()
  expect(revoke).not.toHaveBeenCalled()
  expect(get().patch(id, { rotation: 20 })).toBe(true)
  expect(get()).toMatchObject({ project: { version: 2 }, canRedo: false })
  expect(revoke).toHaveBeenCalledTimes(2)
  for (const asset of [photo, background]) {
    expect(revoke).toHaveBeenCalledWith(asset.image.src)
    expect(() => getAsset(asset.id)).toThrow('找不到图片素材')
  }
})

it.each(['none', 'window', 'background'] as const)(
  'refuses preset cut and protects locked backgrounds without replacing clipboard or redo (%s)',
  async (locked) => {
    const { parent, other, source } = await load(locked)
    get().select(other.id)
    send('copy')
    const previous = new Map(fields)
    const ids = locked === 'none' ? [parent.id] : [other.id, parent.id]
    get().selectMany(ids)
    expect(get().patch(other.id, { x: 32 })).toBe(true)
    const edited = get().project
    get().undo()
    const before = get()
    expect(before.project).toBe(source)
    expect(before).toMatchObject({ selectedIds: ids, canRedo: true, canUndo: false })
    send('cut')
    expect(get()).toBe(before)
    if (locked === 'background') {
      expect(get().remove(parent.id)).toBe(false)
      expect(get()).toBe(before)
    }
    expect(fields).toEqual(previous)
    expect(clipboardAssetIds()).toEqual([])
    get().redo()
    expect(get().project).toBe(edited)
    get().loadProject(ordinary())
    send('paste')
    expect(get().project.version).toBe(2)
    expect(get().project.layers.map((l) => l.marker?.number)).toEqual([2, 1])
  },
)

it('cuts an ordinary sibling from V3 and pastes it in V2 without promoting the target', async () => {
  const { parent, other, source, background, photo } = await load()
  send('copy')
  get().select(other.id)
  send('cut')
  const cut = get().project
  expect(cut).toEqual({ ...source, layers: [parent] })
  expect(get().selectedIds).toEqual([parent.id])
  expect(clipboardAssetIds()).toEqual([])
  get().undo()
  expect(get().project).toBe(source)
  expect(get()).toMatchObject({ selectedIds: [other.id], canUndo: false })
  get().redo()
  expect(get().project).toBe(cut)
  expect(get().selectedIds).toEqual([parent.id])
  const target = ordinary()
  get().loadProject(target)
  for (const asset of [background, photo])
    expect(() => getAsset(asset.id)).toThrow('找不到图片素材')
  send('paste')
  expect(errors).not.toHaveBeenCalled()
  const pasted = get().project
  expect(pasted.version).toBe(2)
  expect(pasted.layers[1].marker).toEqual(other.marker)
  expect(get().selectedIds).toEqual([pasted.layers[1].id])
  get().undo()
  expect(get().project).toBe(target)
  expect(get()).toMatchObject({ selectedIds: [], canUndo: false, dirty: false })
})

it('keeps the V2 target and redo untouched when the image background exceeds the layer limit', async () => {
  const { background, photo } = await load()
  send('copy')
  const row = marker(2)
  // Three slots remain, but the parent, two windows and background need four.
  const layers = Array.from({ length: MAX_LAYERS - 3 }, (_, i) => ({ ...row, id: `m${i}` }))
  get().loadProject({ ...ordinary(), layers })
  get().select('m1')
  expect(get().remove('m0')).toBe(true)
  const smaller = get().project
  get().undo()
  const before = get()
  send('paste')
  expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/粘贴.*图层数量超限/))
  expect(get()).toBe(before)
  expect(clipboardAssetIds()).toEqual([background.id, photo.id])
  get().redo()
  expect(get().project).toBe(smaller)
  send('paste')
  expect(errors).toHaveBeenCalledTimes(1)
  expect(get().project.version).toBe(3)
  expect(get().project.layers).toHaveLength(MAX_LAYERS - 3)
  expect(get().project.layers.at(-1)?.preset).toBeDefined()
})
