import { beforeEach, expect, it, vi } from 'vitest'
import type { Layer, Project, Redaction } from '../model'
import { archiveLayout, encodeArchive, MAX_ARCHIVE_BYTES, MAX_MANIFEST_BYTES } from './archive'
import { captureProject, checkProjectEdit, checkTextContent, prepareProject } from './index'
import { prepareManifest } from './pack'

// Exercise the real V1 schema, snapshot, serializer and ZIP accounting without decoding images.
const files = new Map<string, File>()
vi.mock('../assets', () => ({
  getAsset(id: string) {
    const file = files.get(id)
    if (!file) throw Error('找不到图片素材')
    return { file }
  },
  prepareProjectAssets: async (staged: Map<string, File>) => () => {
    for (const [id, file] of staged) files.set(id, file)
  },
}))

const asset = 'a'.repeat(64)
const project = (layers: Layer[]): Project => ({ version: 1, width: 640, height: 480, layers })
const image = (id: string, name = 'a', assetId = asset): Layer => ({
  id,
  name,
  assetId,
  x: 9,
  y: 20,
  width: 16,
  height: 16,
  rotation: 0,
  opacity: 1,
  visible: true,
})
const bytes = (p: Project) => prepareManifest(captureProject(p)).byteLength
const update = (p: Project, ...changes: Partial<Layer>[]): Project => ({
  ...p,
  layers: p.layers.map((l, i) => (changes[i] ? { ...l, ...changes[i] } : l)),
})

function padded(layers: Layer[], free = 0) {
  const empty = project([...layers, image('padding', '')])
  const name = 'x'.repeat(MAX_MANIFEST_BYTES - free - bytes(empty))
  return project([...layers, image('padding', name)])
}

beforeEach(() => {
  files.clear()
  files.set(asset, new File(['pixels'], '图.png', { type: 'image/png' }))
})

it('tracks exact JSON escaping, UTF-8, digit growth and optional fields across revisions', () => {
  const layer = image('edit')
  const changed = { ...layer, name: '中文😀"\\\n\u0000\ud800', x: 10, visible: false, locked: true }
  const growth =
    Buffer.byteLength(JSON.stringify(changed)) - Buffer.byteLength(JSON.stringify(layer))
  const initial = padded([layer], growth)
  checkProjectEdit(project([]), initial)
  const full = update(initial, changed)
  checkProjectEdit(initial, full)
  expect(bytes(full)).toBe(MAX_MANIFEST_BYTES)
  const overflow = update(full, { x: 100 })
  expect(() => checkProjectEdit(full, overflow)).toThrow('清单条目大小')
  expect(() => bytes(overflow)).toThrow('清单条目大小')
  const shorter = update(full, { locked: undefined })
  checkProjectEdit(full, shorter)
  expect(bytes(shorter)).toBeLessThan(MAX_MANIFEST_BYTES)
  checkProjectEdit(shorter, full)
})

it('checks the net size of the whole edit even if the growing layer comes first', () => {
  const base = padded([image('first'), image('second', '字b')])
  checkProjectEdit(project([]), base)
  expect(() => checkProjectEdit(base, update(base, { name: 'a字' }))).toThrow('清单条目大小')
  const balanced = update(base, { name: 'a字' }, { name: 'b' })
  checkProjectEdit(base, balanced)
  expect(bytes(balanced)).toBe(MAX_MANIFEST_BYTES)
  const excess = update(balanced, { name: 'a' }, { name: 'b字!' })
  expect(() => checkProjectEdit(balanced, excess)).toThrow('清单条目大小')
})

it('measures a cold baseline once after a rejected first preview and skips unrelated layers', () => {
  const base = padded([{ ...image('edit'), adjustments: { brightness: 1 } }])
  const pad = base.layers[1]
  const name = pad.name
  const read = vi.fn(() => name)
  Object.defineProperty(pad, 'name', { get: read })
  const preview = (brightness: number) => update(base, { adjustments: { brightness } })
  expect(() => checkProjectEdit(base, preview(10))).toThrow('清单条目大小')
  expect(read).toHaveBeenCalled()
  read.mockClear()
  expect(() => checkProjectEdit(base, preview(11))).toThrow('清单条目大小')
  checkProjectEdit(base, preview(2))
  expect(read).not.toHaveBeenCalled()
})

it('rechecks board, layer IDs, file metadata and count after structural changes', () => {
  const base = padded([image('a'), image('b')])
  checkProjectEdit(project([]), base)
  expect(() => checkProjectEdit(base, { ...base, width: 1000 })).toThrow('清单条目大小')
  expect(() => checkProjectEdit(base, update(base, { id: 'b' }))).toThrow('重复图层')
  const other = 'b'.repeat(64)
  files.set(other, new File(['pixels B'], 'b.png'))
  expect(() => checkProjectEdit(base, update(base, { assetId: other }))).toThrow('清单条目大小')
  expect(() => checkProjectEdit(base, project(Array<Layer>(10_001).fill(image('a'))))).toThrow(
    '10,000',
  )
  const moved = project([base.layers[1], base.layers[0], base.layers[2]])
  checkProjectEdit(base, moved)
  checkProjectEdit(moved, project(moved.layers.slice(0, 2)))
})

it('enforces schema on changed layers including a distinct 10,001st redaction error', () => {
  const redactions = Array.from({ length: 10_000 }, (_, i): Redaction => ({
    id: 'r' + i,
    kind: 'rect',
    rect: { x: 0, y: 0, width: 1, height: 1 },
    effect: 'solid',
    color: '#000000',
    brushSize: 20,
    strength: 10,
  }))
  const base = project([image('edit')])
  checkProjectEdit(project([]), base)
  checkProjectEdit(base, update(base, { x: 1e9 }))
  expect(() => checkProjectEdit(base, update(base, { x: 1e9 + 1 }))).toThrow('无效')
  const full = update(base, { redactions })
  checkProjectEdit(base, full)
  const extra = update(full, { redactions: [...redactions, { ...redactions[0], id: 'extra' }] })
  expect(() => checkProjectEdit(full, extra)).toThrow(/10,000.*打码区域/)
  expect(() => bytes(extra)).toThrow(/10,000.*打码区域/)
})

it('counts four unique files, JSON and directory bytes at the ZIP32 boundary without reading pixels', () => {
  const maxFile = 1024 ** 3
  const ids = ['a', 'b', 'c', 'd'].map((c) => c.repeat(64))
  const read = vi.fn(() => {
    throw Error('不应读取原图')
  })
  const sized = (size: number) =>
    Object.defineProperties(new File([], 'a.png'), {
      size: { value: size },
      arrayBuffer: { value: read },
    })
  for (const id of ids) files.set(id, sized(maxFile))
  files.set(ids[3], sized(maxFile - 10_000))
  const base = project([...ids.map((id, i) => image('l' + i, 'a', id)), image('copy')])
  function total(p: Project) {
    const snapshot = captureProject(p)
    expect(snapshot.files).toHaveLength(4)
    const entries = new Map(
      snapshot.files.map(({ id, file }) => ['assets/' + id, { byteLength: file.size }]),
    )
    entries.set('project.json', prepareManifest(snapshot))
    return archiveLayout(entries).total
  }
  files.set(ids[3], sized(maxFile - 10_000 + MAX_ARCHIVE_BYTES - total(base) - 1))
  checkProjectEdit(project([]), base)
  const full = update(base, { name: 'ab' })
  checkProjectEdit(base, full)
  expect(total(full)).toBe(MAX_ARCHIVE_BYTES)
  const excess = update(full, { name: 'abc' })
  expect(() => checkProjectEdit(full, excess)).toThrow('ZIP32')
  expect(() => bytes(excess)).toThrow('ZIP32')
  const smaller = project(full.layers.filter((l) => l.assetId !== ids[3]))
  checkProjectEdit(full, smaller)
  checkProjectEdit(smaller, update(smaller, { name: 'abc' }))
  expect(read).not.toHaveBeenCalled()
})

it('skips serialization of short input and checks long text after JSON escaping before layout', () => {
  const stringify = vi.spyOn(JSON, 'stringify')
  try {
    checkTextContent('正常文字😀')
    expect(stringify).not.toHaveBeenCalled()
  } finally {
    stringify.mockRestore()
  }
  checkTextContent('x'.repeat(MAX_MANIFEST_BYTES - 3))
  for (const [unit, size] of [
    ['x', 1],
    ['字', 3],
    ['\u0000', 6],
  ] as const)
    expect(() => checkTextContent(unit.repeat(Math.ceil(MAX_MANIFEST_BYTES / size)))).toThrow(
      '清单条目大小',
    )
})

it('opens compact V1 numbers using staged metadata, then permits a shortening or deletion to recover', async () => {
  const body = new Uint8Array([1, 2, 3])
  // File normalizes the MIME type on open; a valid original manifest keeps its exact spelling.
  const assets = [{ id: asset, name: '新图像.png', mime: 'IMAGE/PNG', size: body.length }]
  function compact(padding: string) {
    const doc = { ...project([image('a', 'ab'), image('pad', padding)]), width: 1000 }
    const json = JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project: doc, assets })
    return new TextEncoder().encode(json.replace('"width":1000', '"width":1e3'))
  }
  const manifest = compact('x'.repeat(MAX_MANIFEST_BYTES - compact('').length))
  const zip = encodeArchive(
    new Map([
      ['project.json', manifest],
      ['assets/' + asset, body],
    ]),
  )
  const { project: opened, publishAssets } = await prepareProject(zip)
  publishAssets()
  const snapshot = captureProject(opened)
  expect(snapshot.files[0].file.type).toBe('image/png')
  expect(Buffer.compare(prepareManifest(structuredClone(snapshot)), manifest)).toBe(0)
  expect(() => prepareManifest({ project: opened, files: snapshot.files })).toThrow('清单条目大小')
  expect(bytes(opened)).toBe(MAX_MANIFEST_BYTES)
  expect(snapshot.original?.manifest.buffer.byteLength).toBe(manifest.byteLength)
  snapshot.original!.manifest.fill(0)
  expect(Buffer.compare(prepareManifest(captureProject(opened)), manifest)).toBe(0)
  expect(() => prepareManifest({ ...snapshot, project: { ...opened } })).toThrow('清单条目大小')
  expect(() => checkProjectEdit(opened, update(opened, { x: 8 }))).toThrow('清单条目大小')
  const fixed = update(opened, { name: 'a' })
  checkProjectEdit(opened, fixed)
  expect(bytes(fixed)).toBe(MAX_MANIFEST_BYTES)
  const deleted = project([opened.layers[0]])
  checkProjectEdit(opened, deleted)
  expect(bytes(deleted)).toBeLessThan(MAX_MANIFEST_BYTES)
})

// Simulate a small container for failure and rollback coverage without allocating GiBs.
vi.mock('./limits', () => ({ MAX_MANIFEST_BYTES: 4 * 1024 * 1024, MAX_LAYERS: 10_000 }))
