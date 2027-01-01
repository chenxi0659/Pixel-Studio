import { beforeEach, expect, it, vi } from 'vitest'
import { imageAssetId } from './image-fixture'
import { draftProject, onEditError, retainedIds, useEditor } from '../src/core/store'
import type { Change, Layer, Project, Redaction } from '../src/model'
import { captureProject } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { measureManifest, prepareManifest } from '../src/project/pack'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const v1 = (...layers: Layer[]): Project => ({ version: 1, width: 640, height: 480, layers })
const bytes = (project: Project) => prepareManifest(captureProject(project)).byteLength

function image(id: string, x: number, groupId?: string): Layer {
  return {
    id,
    groupId,
    assetId: imageAssetId,
    name: id,
    x,
    y: 100,
    width: 80,
    height: 80,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}

function covered(id: string, x: number, color: string): Layer {
  const region: Redaction = {
    id: 'r',
    kind: 'rect',
    rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
    effect: 'solid',
    color,
    strength: 16,
    brushSize: 40,
  }
  return { ...image(id, x), redactions: [region] }
}

beforeEach(() => get().reset())

const single = image('shared', 100)
const pair = [image('a', 300, 'shared'), image('b', 400, 'shared')]

it('refuses additions that would silently join an existing group', () => {
  const e = get()
  e.loadProject(v1(...pair))
  e.select('a')
  const previous = get()
  expect(e.add([single, image('other', 400, 'shared')])).toBe(false)
  expect(get()).toBe(previous)
  // An unrelated layer is free to use the same ID as a group.
  expect(e.add([single])).toBe(true)
  expect(get().selectedIds).toEqual(['shared'])
})

it('rejects an entire transform when one member has invalid geometry, preserving redo', () => {
  const e = get()
  e.loadProject(v1(...pair))
  e.select('b')
  e.remove('a')
  e.undo()
  const previous = get()
  expect(e.patchMany({ a: { x: NaN }, b: { x: 35 } })).toBe(false)
  expect(get()).toBe(previous)
  e.redo()
  expect(get().project.layers).toHaveLength(0)
})

it('reports failed redaction allocation once without changing the active region or history', () => {
  const layer = covered('photo', 50, '#112233')
  const id = crypto.randomUUID()
  layer.redactions![0].id = id
  const e = get()
  e.loadProject(v1(layer))
  e.select(layer.id)
  e.beginPrivacy()
  e.selectRedaction(id)
  const before = get()
  const notify = vi.fn()
  const stop = onEditError(notify)
  const generate = vi.spyOn(crypto, 'randomUUID').mockReturnValue(id)
  try {
    e.addRedaction({ kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } })
    expect(get()).toBe(before)
    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('无法新增打码区域'))
  } finally {
    stop()
    generate.mockRestore()
  }
})

it.each([
  { last: 'layer', layers: [...pair, single], selected: ['shared'], remaining: pair },
  { last: 'group', layers: [single, ...pair], selected: ['a', 'b'], remaining: [single] },
])(
  'selects and deletes only the last imported $last when layer and group IDs match',
  ({ layers, selected, remaining }) => {
    const e = get()
    expect(e.add(layers)).toBe(true)
    expect.soft(get().selectedIds).toEqual(selected)
    expect(e.remove(selected[0])).toBe(true)
    expect(get().project.layers.map((layer) => layer.id)).toEqual(
      remaining.map((layer) => layer.id),
    )
    expect(get().selectedIds).toEqual(remaining.map((layer) => layer.id))
    e.undo()
    expect(get().project.layers).toEqual(layers)
    expect(get().selectedIds).toEqual(selected)
  },
)

it('aligns the namesake group and layer as two units without changing the group spacing', () => {
  const e = get()
  const original = v1(single, ...pair)
  e.loadProject(original)
  e.select(single.id)
  e.toggle('b')
  expect(get().selectedIds).toEqual(['shared', 'a', 'b'])
  e.align('left')
  expect(get().project.layers.map((layer) => layer.x)).toEqual([100, 100, 200])
  e.undo()
  expect(get().project).toEqual(original)
  expect(get().canUndo).toBe(false)
})

it('groups a layer with its namesake group and restores both units on undo', () => {
  const e = get()
  const original = v1(single, ...pair)
  e.loadProject(original)
  e.selectMany(['a', single.id])
  e.group()
  e.select(single.id)
  expect(get().selectedIds).toEqual(['a', 'b', single.id])
  e.undo()
  expect(get().project).toEqual(original)
  e.select(single.id)
  expect(get().selectedIds).toEqual([single.id])
})

it('accepts edits to __proto__ but ignores inherited entries in a batch', () => {
  const e = get()
  e.loadProject(v1(image('__proto__', 300), image('other', 100)))
  e.selectMany(['other', '__proto__'])
  e.align('left')
  expect(get().project.layers.map((layer) => layer.x)).toEqual([100, 100])
  const updates: Record<string, Change> = Object.create({ ['__proto__']: { visible: false } })
  updates.other = { x: 200 }
  expect(e.patchMany(updates)).toBe(true)
  expect(get().project.layers[0]).toMatchObject({ id: '__proto__', x: 100, visible: true })
  expect(get().project.layers[1].x).toBe(200)
})

it('remaps equal image-local redaction IDs independently in one reversible duplicate', () => {
  const e = get()
  const original = v1(covered('a', 100, '#112233'), covered('b', 200, '#445566'))
  e.loadProject(original)
  e.selectMany(['a', 'b'])
  e.duplicate('b')
  const copied = get().project
  const copies = copied.layers.slice(2)
  expect(copies).toHaveLength(2)
  expect(get().selectedIds).toEqual(copies.map((layer) => layer.id))
  const regions = copies.map((layer) => layer.redactions![0])
  expect(copied.layers.slice(0, 2).map((layer) => layer.redactions![0].id)).toEqual(['r', 'r'])
  expect.soft(new Set(['r', ...regions.map((region) => region.id)]).size).toBe(3)
  for (const [i, region] of regions.entries()) {
    expect(region).toEqual({ ...original.layers[i].redactions![0], id: region.id })
  }
  expect(copied.layers.every((layer) => layer.assetId === imageAssetId)).toBe(true)
  expect(captureProject(copied).files.map(({ id }) => id)).toEqual([imageAssetId])
  expect(retainedIds()).toEqual(new Set([imageAssetId]))
  e.undo()
  expect(get().project).toEqual(original)
  expect(get().selectedIds).toEqual(['a', 'b'])
  expect(get().canUndo).toBe(false)
  e.redo()
  expect(get().project).toEqual(copied)
  e.select(copies[0].id)
  e.beginPrivacy()
  e.selectRedaction(regions[0].id)
  e.configurePrivacy({ color: '#abcdef' })
  expect(get().project.layers.map((layer) => layer.redactions![0].color)).toEqual([
    '#112233',
    '#445566',
    '#abcdef',
    '#445566',
  ])
  e.undo()
  expect(get().project).toEqual(copied)
})

it('publishes nothing and preserves redo when a fresh region UUID costs one byte too many', () => {
  const e = get()
  const source = covered('a', 100, '#112233')
  const padding = image('padding', 300)
  // Measure a real duplicate so the test need not reproduce naming or placement rules.
  e.loadProject(v1(source, padding))
  e.duplicate(source.id)
  const copy = get().project.layers[2]
  const region = copy.redactions![0]
  const remapped = { ...copy, redactions: [{ ...region, id: crypto.randomUUID() }] }
  const extra = MAX_MANIFEST_BYTES + 1 - bytes(v1(source, padding, remapped))
  const filler = { ...padding, name: padding.name + 'x'.repeat(extra) }
  const legacy = { ...copy, redactions: [{ ...region, id: 'r' }] }
  expect(bytes(v1(source, filler, legacy))).toBeLessThan(MAX_MANIFEST_BYTES)
  const candidate = captureProject(v1(source, filler, remapped))
  expect(measureManifest(candidate).size.manifestBytes).toBe(MAX_MANIFEST_BYTES + 1)

  const original = v1(source, filler)
  e.loadProject(original)
  e.select(source.id)
  expect(e.patch(source.id, { rotation: 1 })).toBe(true)
  const saved = get().project
  e.markSaved(saved)
  e.undo()
  expect(get().canRedo).toBe(true)
  const notices: string[] = []
  let updates = 0
  const unsubscribe = useEditor.subscribe(() => updates++)
  const stop = onEditError((message) => notices.push(message))
  try {
    e.duplicate(source.id)
  } finally {
    unsubscribe()
    stop()
  }
  expect.soft({ updates, notices, canUndo: get().canUndo, canRedo: get().canRedo }).toEqual({
    updates: 0,
    notices: [expect.stringContaining('清单条目大小')],
    canUndo: false,
    canRedo: true,
  })
  expect.soft(get().project === original && draftProject() === original).toBe(true)
  expect.soft(get().selectedIds).toEqual([source.id])
  e.redo()
  expect(get().project === saved).toBe(true)
  expect(get().dirty).toBe(false)
})
