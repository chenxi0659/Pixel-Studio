import { afterEach, expect, it, vi } from 'vitest'
import { imageAssetId } from './image-fixture'
import { redactionKey, redactionLayers, resolveRedaction } from '../src/core/references'
import { draftProject, onEditError, useEditor } from '../src/core/store'
import type { Layer, Project, Redaction } from '../src/model'
import { captureProject, checkProjectEdit } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { parseManifest } from '../src/project/manifest'
import { measureManifest, prepareManifest } from '../src/project/pack'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const key = redactionKey('photo', 'r')
const region: Redaction = {
  id: 'r',
  kind: 'rect',
  rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
  effect: 'solid',
  color: '#112233',
  strength: 16,
  brushSize: 40,
}
const image: Layer = {
  id: 'photo',
  assetId: imageAssetId,
  name: '原图',
  x: 50,
  y: 50,
  width: 100,
  height: 100,
  rotation: 0,
  visible: true,
  opacity: 1,
}
const covered = { ...image, redactions: [region] }
const board = (layers: Layer[]): Project => ({ version: 1, width: 1000, height: 480, layers })
const save = (project: Project) => prepareManifest(captureProject(project))

afterEach(() => get().reset())

// Construct old JSON independently, so an accidental expansion in the writer is observable.
function legacy(project: Project) {
  const assets = captureProject(project).files.map(({ id, file }) => ({
    id,
    name: file.name,
    mime: file.type,
    size: file.size,
  }))
  return JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets })
}

it('keeps image-local IDs distinct from other copies, group names and 128-character layer IDs', () => {
  const longest = 'a_-0'.repeat(32)
  const regions = [longest, '__proto__', 'constructor'].map((id) => ({ ...region, id }))
  const original = board([
    { ...image, id: longest, redactions: regions },
    { ...image, id: '__proto__', groupId: longest, redactions: regions },
    { ...image, id: 'constructor', groupId: longest, redactions: regions },
  ])
  const raw = Buffer.from(legacy(original))
  const { project } = parseManifest(raw)
  const ids = project.layers.flatMap(redactionLayers).map((child) => child.id)
  expect(new Set(ids).size).toBe(9)
  expect(ids).toEqual(
    original.layers.flatMap((source) => regions.map(({ id }) => redactionKey(source.id, id))),
  )
  const saved = save(project)
  expect(saved.byteLength).toBe(raw.byteLength)
  const reopened = parseManifest(saved)
  expect(reopened.formatVersion).toBe(2)
  expect(reopened.assets.size).toBe(1)
  expect(reopened.project.layers).toEqual(original.layers)
  for (const source of reopened.project.layers) {
    for (const [index, item] of source.redactions!.entries()) {
      const id = redactionKey(source.id, item.id)
      const child = resolveRedaction(reopened.project.layers, id)
      expect(child).toMatchObject({
        kind: 'redaction',
        id,
        index,
        sourceId: source.id,
        visible: true,
        locked: false,
      })
      expect(child?.source).toBe(source)
      expect(child?.value).toBe(item)
    }
  }
  for (const id of [longest, '__proto__', `${ids[0]}:extra`, redactionKey('absent', longest)])
    expect(resolveRedaction(project.layers, id)).toBeUndefined()
  expect(resolveRedaction(project.layers.slice(1), ids[0])).toBeUndefined()

  const target = redactionKey('__proto__', longest)
  const e = get()
  e.loadProject(reopened.project)
  e.select(target)
  expect(get().selectedIds).toEqual([target])
  expect(e.patchRedaction(target, { locked: true })).toBe(true)
  const edited = parseManifest(save(get().project)).project
  const locked = edited.layers.flatMap(redactionLayers).filter((child) => child.locked)
  expect(locked.map((child) => child.id)).toEqual([target])
  e.undo()
  expect(get().project === reopened.project).toBe(true)
  expect(get().selectedIds).toEqual([target])
})

it('rejects duplicate local IDs, overlong IDs and a derived selection key stored as an ID', () => {
  for (const id of [region.id, 'a'.repeat(129), key]) {
    const invalid = board([{ ...image, redactions: [region, { ...region, id }] }])
    expect(() => parseManifest(Buffer.from(legacy(invalid)))).toThrow('无效或重复图层')
  }
})

it('resolves state and position by owner and local ID after reordering and saving', () => {
  const other = { ...image, id: 'other', redactions: [region] }
  const hidden: Redaction = { ...region, layerState: { hidden: true, locked: true } }
  const project: Project = { ...board([other, { ...image, redactions: [hidden] }]), version: 2 }
  expect(resolveRedaction(project.layers, key)?.index).toBe(0)
  const reordered = { ...image, redactions: [{ ...region, id: 'next' }, hidden] }
  const { layers } = parseManifest(save({ ...project, layers: [reordered, other] })).project
  expect(resolveRedaction(layers, key)).toMatchObject({ index: 1, visible: false, locked: true })
  expect(redactionLayers(layers[1])[0]).toMatchObject({ index: 0, visible: true, locked: false })
  expect(resolveRedaction(layers, redactionKey('other', 'next'))).toBeUndefined()
})

it('rejects non-boolean V2 flags before a truthy string can hide a solid cover', () => {
  const valid = save(board([covered]))
  for (const layerState of [{ hidden: 'false' }, { locked: 1 }]) {
    const invalid = JSON.parse(new TextDecoder().decode(valid))
    invalid.redactionLayers = 1
    invalid.project.layers[0].redactions[0].layerState = layerState
    expect(() => parseManifest(Buffer.from(JSON.stringify(invalid)))).toThrow()
  }
})

it.each([1, 2])(
  'keeps unmarked V%i covers visible even if old extensions look like child flags',
  (version) => {
    const input = JSON.parse(legacy(board([covered])))
    input.formatVersion = input.project.version = version
    input.project.layers[0].redactions[0].layerState = { hidden: true, locked: true }
    const read = () => parseManifest(Buffer.from(JSON.stringify(input)))
    expect(read().project.layers[0].redactions).toEqual([region])
    input.redactionLayers = version === 1 ? 1 : 2
    expect(read).toThrow('不支持此打码图层版本')
  },
)

it('round-trips 10,000 layers plus 10,000 children on one image and enforces each limit separately', () => {
  const children = Array.from({ length: 10_000 }, (_, i) => ({ ...region, id: `r${i}` }))
  const layers = Array.from({ length: 10_000 }, (_, i) => ({ ...image, id: `i${i}` }))
  layers[0].redactions = children
  layers[1].redactions = [children[0]]
  const raw = Buffer.from(legacy(board(layers)))
  expect(raw.byteLength).toBeLessThan(MAX_MANIFEST_BYTES)
  const { project } = parseManifest(raw)
  const saved = save(project)
  expect(saved.byteLength).toBe(raw.byteLength)
  const opened = parseManifest(saved).project
  expect(opened.layers.length).toBe(10_000)
  const nodes = redactionLayers(opened.layers[0])
  expect(new Set(nodes.map((node) => node.id)).size).toBe(10_000)
  expect(resolveRedaction(opened.layers, redactionKey('i0', 'r9999'))?.index).toBe(9999)
  expect(resolveRedaction(opened.layers, redactionKey('i1', 'r0'))?.index).toBe(0)
  const extra = { ...opened, layers: [...opened.layers, image] }
  expect(() => checkProjectEdit(opened, extra)).toThrow('10,000')
  const e = get()
  const target = redactionKey('i0', 'r9999')
  e.loadProject(opened)
  e.select(target)
  expect(e.patchRedaction(target, { locked: true })).toBe(true)
  e.undo()
  const before = get()
  expect(e.pasteRedaction('i0', region)).toBe(false)
  expect(get() === before).toBe(true)
  expect(get().selectedIds).toEqual([target])
  e.redo()
  expect(resolveRedaction(get().project.layers, target)?.locked).toBe(true)
})

function atLimit(spare: number, compact = false) {
  const padding = { ...image, id: 'padding', name: '' }
  const json = legacy(board([covered, padding]))
  const encoded = compact ? json.replace('"width":1000', '"width":1e3') : json
  const fill = 'x'.repeat(MAX_MANIFEST_BYTES - spare - Buffer.byteLength(encoded))
  const raw = Buffer.from(encoded.replace('"name":""', `"name":"${fill}"`))
  expect(raw.byteLength).toBe(MAX_MANIFEST_BYTES - spare)
  return raw
}

const lockBytes = Buffer.byteLength(',"redactionLayers":1,"layerState":{"locked":true}')

it('reuses a compact V1 at 4 MiB only for the original snapshot, including a Worker clone', () => {
  const raw = atLimit(0, true)
  const { project } = parseManifest(raw)
  const snapshot = { ...captureProject(project), original: { project, manifest: raw } }
  expect(measureManifest(snapshot).size.manifestBytes).toBe(MAX_MANIFEST_BYTES + 1)
  expect(Buffer.compare(prepareManifest(snapshot), raw)).toBe(0)
  const cloned = structuredClone(snapshot)
  const saved = prepareManifest(cloned)
  expect(Buffer.compare(saved, raw)).toBe(0)
  const reopened = parseManifest(saved)
  expect(reopened.formatVersion).toBe(1)
  expect(resolveRedaction(reopened.project.layers, key)?.value).toEqual(region)
  expect(() => prepareManifest({ ...cloned, project: { ...cloned.project } })).toThrow(
    '清单条目大小',
  )
})

it('locks a child at exactly 4 MiB and drops the optional state when unlocked after reopening', () => {
  const { project } = parseManifest(atLimit(lockBytes))
  const e = get()
  e.loadProject(project)
  e.select(key)
  expect(e.patchRedaction(key, { locked: true })).toBe(true)
  const saved = save(get().project)
  expect(saved.byteLength).toBe(MAX_MANIFEST_BYTES)
  const opened = parseManifest(saved).project
  expect(resolveRedaction(opened.layers, key)?.locked).toBe(true)
  e.loadProject(opened)
  e.select(key)
  expect(e.patchRedaction(key, { locked: false })).toBe(true)
  expect(save(get().project).byteLength).toBe(MAX_MANIFEST_BYTES - lockBytes)
  e.undo()
  expect(get().project === opened).toBe(true)
  expect(get().selectedIds).toEqual([key])
})

it.each([
  { name: 'a lock one byte over 4 MiB', compact: false, spare: lockBytes - 1 },
  { name: 'a compact V1 requiring its original bytes', compact: true, spare: 0 },
])(
  'preserves the selected child, saved redo and draft when rejecting $name',
  ({ compact, spare }) => {
    const raw = atLimit(spare, compact)
    const { project } = parseManifest(raw)
    const e = get()
    e.loadProject(project)
    e.select(key)
    expect(e.patch('photo', { name: '图' })).toBe(true)
    const saved = get().project
    e.markSaved(saved)
    e.undo()
    expect(get().selectedIds).toEqual([key])
    const before = get()
    const notify = vi.fn()
    const stop = onEditError(notify)
    try {
      expect(e.patchRedaction(key, { locked: true })).toBe(false)
      expect(notify).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('清单条目大小'))
    } finally {
      stop()
    }
    expect(get() === before).toBe(true)
    expect(draftProject() === project).toBe(true)
    e.redo()
    expect(get().project === saved).toBe(true)
    expect(draftProject()).toBeNull()
    const reopened = parseManifest(save(saved))
    expect(reopened.formatVersion).toBe(2)
    expect(resolveRedaction(reopened.project.layers, key)?.value).toEqual(region)
  },
)
