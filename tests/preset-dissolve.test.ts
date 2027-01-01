import { PNG } from 'pngjs'
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { collect, getAsset, importLayer } from '../src/assets'
import { presetGeometry } from '../src/core/preset'
import { draftProject, onEditError, retainedIds, useEditor } from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, PresetMask, PresetParent, PresetWindow, Redaction } from '../src/model'
import { captureProject, encodeProject, prepareProject } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { measureManifest } from '../src/project/pack'
import { validateProject } from '../src/project/schema'
import { archiveVersion, autosaveToken, saveToken } from '../src/project/writePolicy'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const marker = (n: number) => makeMarker(defaultMarker, n, { x: 20, y: 30 })
const errors = vi.fn()

beforeEach(() => {
  errors.mockClear()
  const stop = onEditError(errors)
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  return () => {
    stop()
    get().reset()
    collect(new Set())
    vi.unstubAllGlobals()
  }
})

async function photo(id: string, blue: number): Promise<PresetWindow['image']> {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([20, 40, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${id}.png`, { type: 'image/png' })
  const image = await importLayer(file, get().project, 0)
  return { ...image, id, assetId: image.assetId!, x: 34, y: 48, width: 96, height: 104 }
}

function cover(): Redaction {
  return {
    id: 'cover',
    kind: 'brush',
    points: [{ x: 0.25, y: 0.5 }],
    effect: 'solid',
    brushSize: 10,
    strength: 8,
    color: '#445566',
    layerState: { locked: true, hidden: true },
  }
}

async function fixture(suffix = '') {
  const left = await photo('left' + suffix, 40)
  const background = await photo('background' + suffix, 180)
  const right: PresetWindow['image'] = {
    ...left,
    id: 'right' + suffix,
    name: '右图',
    x: 150,
    y: 40,
    width: 80,
    height: 60,
    opacity: 0.75,
    rotation: 90,
    flipX: true,
    flipY: true,
    crop: { x: 0.125, y: 0.5, width: 0.5, height: 0.25 },
    mask: 'ellipse',
    maskAngle: 37,
    innerZoom: 1.5,
    innerX: 0.125,
    innerY: -0.25,
    adjustments: { temperature: -20, exposure: 30 },
    decoration: { borderWidth: 3 },
  }
  const preset: PresetMask = {
    x: 10,
    y: 20,
    scale: 2,
    backgroundFrame: { left: 0, top: 0, right: 200, bottom: 100 },
    background: { kind: 'image', image: background },
    windows: [
      { id: 'z', frame: { left: 110, top: 0, right: 200, bottom: 100 }, image: right },
      { id: 'a', frame: { left: 0, top: 0, right: 100, bottom: 100 }, image: left },
    ],
  }
  const parent: PresetParent = {
    id: 'mask' + suffix,
    name: '双窗',
    visible: true,
    opacity: 0.5,
    preset,
    ...presetGeometry(preset),
  }
  return { parent, left, right, background }
}

function load(layers: Layer[], selectedIds: string[]) {
  const source = validateProject({ version: 3, width: 640, height: 480, layers })
  get().loadProject(source)
  get().selectMany(selectedIds)
}

function dissolve(id: string, released: string[]) {
  const { project, selectedIds, selectedId } = get()
  const original = structuredClone(project)
  const updates = vi.fn()
  onTestFinished(useEditor.subscribe(updates))
  expect(get().remove(id)).toBe(true)
  expect(updates).toHaveBeenCalledTimes(1)
  expect(errors).not.toHaveBeenCalled()
  const result = get().project
  const selection = { selectedIds: released, selectedId: released.at(-1) }
  expect(get()).toMatchObject({ ...selection, dirty: true, canUndo: true, canRedo: false })
  expect(result.version).toBe(3)
  expect(draftProject()).toBe(result)
  get().undo()
  expect(get().project).toBe(project)
  expect(project).toEqual(original)
  expect(get()).toMatchObject({
    selectedIds,
    selectedId,
    dirty: false,
    canUndo: false,
    canRedo: true,
  })
  expect(draftProject()).toBeNull()
  get().redo()
  expect(get().project).toBe(result)
  expect(get()).toMatchObject({ ...selection, canRedo: false })
  return result
}

it('restores complete originals in window order at the parent depth and keeps child locks', async () => {
  const { parent, left, right, background } = await fixture()
  left.visible = false
  left.locked = true
  right.redactions = [cover()]
  const below = marker(1)
  const above = marker(2)
  load([below, parent, above], [parent.id])
  const result = dissolve(parent.id, [right.id, left.id])
  // Pan (10,-15) rotates to (15,10). The projected crop centre is (340,120);
  // the flipped crop lies (90,60) from the full source centre after rotation.
  expect(result.layers).toEqual([
    below,
    {
      id: right.id,
      name: right.name,
      assetId: right.assetId,
      x: expect.closeTo(250, 6),
      y: expect.closeTo(60, 6),
      width: 480,
      height: 720,
      opacity: 0.375,
      visible: true,
      rotation: 90,
      flipX: true,
      flipY: true,
      adjustments: right.adjustments,
      decoration: { borderWidth: 6 },
      redactions: [cover()],
    },
    { ...left, x: 78, y: 116, width: 192, height: 208, opacity: 0.5 },
    above,
  ])
  expect(captureProject(result).files.map((f) => f.id)).toEqual([left.assetId])
  expect(retainedIds()).toEqual(new Set([left.assetId, background.assetId]))
  collect(retainedIds())
  expect(getAsset(background.assetId).id).toBe(background.assetId)
})

it('dissolves multiple parents in stack order and deletes only the selected ordinary layers', async () => {
  const a = await fixture()
  const b = await fixture('-b')
  a.right.assetId = (await photo('other', 110)).assetId
  b.parent.visible = false
  b.parent.preset = { ...b.parent.preset, background: { kind: 'solid', color: '#102030' } }
  const middle = (await fixture('-middle')).parent
  middle.locked = true
  const remove = marker(2)
  const above = marker(3)
  load([a.parent, middle, b.parent, remove, above], [b.parent.id, remove.id, a.parent.id])
  const result = dissolve(a.parent.id, [a.right.id, a.left.id, b.right.id, b.left.id])
  expect(result.layers.map((l) => l.id)).toEqual([
    a.right.id,
    a.left.id,
    middle.id,
    b.right.id,
    b.left.id,
    above.id,
  ])
  expect(result.layers.map((l) => l.visible)).toEqual([true, true, true, false, false, true])
  expect(result.layers[0].assetId).toBe(a.right.assetId)
  expect(result.layers[1].assetId).toBe(a.left.assetId)
  expect(result.layers[2]).toBe(middle)
  expect(result.layers[5]).toBe(above)
})

it('keeps V3 grants and reopens the last dissolved preset with just the shared source', async () => {
  const { parent, left, right, background } = await fixture()
  right.redactions = [cover()]
  left.locked = true
  load([parent], [parent.id])
  const result = dissolve(parent.id, [right.id, left.id])
  for (const formatVersion of [2, 3] as const) {
    const file = { name: '作品.pixproj', formatVersion, token: `v${formatVersion}` }
    const token = formatVersion === 3 ? file.token : undefined
    expect(autosaveToken(file, result)).toBe(token)
    expect(saveToken(file, archiveVersion(result), false, false)).toBe(token)
  }
  const bytes = await encodeProject(result)
  get().reset()
  collect(retainedIds())
  const opened = await prepareProject(bytes, 'editor')
  opened.publishAssets()
  get().loadProject(opened.project)
  expect(opened.formatVersion).toBe(3)
  expect(get().project).toEqual(result)
  expect(get()).toMatchObject({ dirty: false, canUndo: false, canRedo: false, selectedIds: [] })
  expect(captureProject(opened.project).files.map((f) => f.id)).toEqual([left.assetId])
  expect(() => getAsset(background.assetId)).toThrow('找不到图片素材')
})

function expectRefusal(sibling: Layer, attempt: () => boolean) {
  expect(get().patch(sibling.id, { x: 21 })).toBe(true)
  const redo = get().project
  get().undo()
  const before = get()
  expect(before).toMatchObject({ canUndo: false, canRedo: true, dirty: false })
  expect(attempt()).toBe(false)
  expect(get()).toBe(before)
  expect(draftProject()).toBeNull()
  get().redo()
  expect(get().project).toBe(redo)
}

it.each(['parent', 'background', 'background cover', 'ordinary cover'])(
  'preserves the entire mixed selection and redo on a locked %s',
  async (lock) => {
    const { parent, background, left } = await fixture()
    const sibling = { ...left, id: 'ordinary' }
    if (lock === 'parent') parent.locked = true
    if (lock === 'background') background.locked = true
    if (lock === 'background cover') background.redactions = [cover()]
    if (lock === 'ordinary cover') sibling.redactions = [cover()]
    load([sibling, parent], [parent.id, sibling.id])
    expectRefusal(sibling, () => get().remove(parent.id))
  },
)

it.each(['single', 'mixed'])(
  'rejects a %s preset cut before preparing the clipboard',
  async (mode) => {
    const { parent } = await fixture()
    const sibling = marker(1)
    const ids = mode === 'single' ? [parent.id] : [parent.id, sibling.id]
    load([parent, sibling], ids)
    const prepareCut = vi.fn(() => true)
    expectRefusal(sibling, () => get().remove(ids.at(-1)!, prepareCut))
    expect(prepareCut).not.toHaveBeenCalled()
  },
)

it('keeps an unrelated selection when targeting an unselected parent', async () => {
  const { parent } = await fixture()
  const sibling = marker(1)
  load([parent, sibling], [sibling.id])
  dissolve(parent.id, [sibling.id])
})

it('does not delete a window, child image or background by its nested ID', async () => {
  const { parent, right, background } = await fixture()
  load([parent], [parent.id])
  const before = get()
  for (const id of [parent.preset.windows[0].id, right.id, background.id]) {
    expect(get().remove(id)).toBe(false)
    expect(get()).toBe(before)
  }
})

it('rejects dissolution when projected numbers expand the manifest past 4 MiB', async () => {
  const { left: photo, parent } = await fixture()
  // Short integer dimensions become long decimals on each released layer. The
  // total growth exceeds the bytes saved by dropping the parent and frames.
  const scale = Math.SQRT2
  const windows = Array.from({ length: 100 }, (_, i) => {
    const left = i % 10
    const top = Math.floor(i / 10)
    return {
      id: i.toString(36),
      frame: { left, top, right: left + 1, bottom: top + 1 },
      image: {
        ...photo,
        id: `image${i}`,
        x: left + 0.5,
        y: top + 0.5,
        width: 1,
        height: 1,
        opacity: 0.1,
      },
    }
  })
  const preset: PresetMask = {
    x: 0,
    y: 0,
    scale,
    windows,
    backgroundFrame: { left: 0, top: 0, right: 10, bottom: 10 },
    background: { kind: 'transparent' },
  }
  const group = { ...parent, preset, ...presetGeometry(preset), opacity: 0.2 }
  const pad = marker(1)
  const source = validateProject({ version: 3, width: 640, height: 480, layers: [pad, group] })
  const bytes = (layers: Layer[]) =>
    measureManifest(captureProject({ ...source, layers })).size.manifestBytes
  pad.name += 'x'.repeat(MAX_MANIFEST_BYTES - bytes(source.layers))
  expect(bytes(source.layers)).toBe(MAX_MANIFEST_BYTES)
  const released = windows.map(({ image }) => ({
    ...image,
    x: image.x * scale,
    y: image.y * scale,
    width: scale,
    height: scale,
    opacity: image.opacity * group.opacity,
  }))
  expect(bytes([pad, ...released])).toBeGreaterThan(MAX_MANIFEST_BYTES)
  load(source.layers, [group.id])
  expectRefusal(pad, () => get().remove(group.id))
  expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/清单条目大小/))
})
