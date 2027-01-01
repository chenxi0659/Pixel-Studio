import { PNG } from 'pngjs'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { collect, getAsset, importLayer } from '../assets'
import type { Project } from '../model'
import {
  archiveLayout,
  createArchiveWriter,
  decodeArchive,
  encodeArchive,
  MAX_ARCHIVE_BYTES,
  MAX_MANIFEST_BYTES,
} from './archive'
import { captureProject, encodeProject, prepareProject } from './index'
import { packProject, prepareManifest, type ProjectSnapshot } from './pack'

afterEach(() => {
  collect(new Set())
  vi.unstubAllGlobals()
})

function pictures(ids: string[]): Project {
  return {
    version: 1,
    width: 1000,
    height: 16,
    layers: ids.map((assetId, index) => ({
      id: `image-${index}`,
      assetId,
      name: '合成.png',
      x: 8,
      y: 8,
      width: 16,
      height: 16,
      rotation: 0,
      opacity: 1,
      visible: true,
    })),
  }
}

function mockDecode() {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
}

it('rejects an oversized combined project before reading any image data', () => {
  const files = Array.from({ length: 4 }, (_, index) => ({
    id: String(index).repeat(64),
    file: Object.defineProperty(new File([], '合成.png'), 'size', { value: 1024 ** 3 - 1 }),
  }))
  const ids = files.map(({ id }) => id)
  const smaller = { project: pictures(ids.slice(0, 3)), files: files.slice(0, 3) }
  expect(() => prepareManifest(smaller)).not.toThrow()
  expect(() => prepareManifest({ project: pictures(ids), files })).toThrow('ZIP32')
})

describe.each([false, true])('snapshot files (compact V1: %s)', (compact) => {
  function fixture(): ProjectSnapshot {
    const files = ['a', 'b'].map((key, index) => {
      const png = new PNG({ width: 1, height: 1 })
      png.data.set([24, 53, 72 + index, 255])
      const bytes = Uint8Array.from(PNG.sync.write(png))
      return {
        id: createHash('sha256').update(bytes).digest('hex'),
        file: new File([bytes], `${key}.png`, { type: 'image/png' }),
      }
    })
    const project = pictures([files[0].id, files[1].id, files[0].id])
    if (!compact) return { project, files }
    const assets = files.map(({ id, file }) => ({
      id,
      name: file.name,
      mime: file.type,
      size: file.size,
    }))
    const json = JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets })
    const manifest = new TextEncoder().encode(json.replace('"width":1000', '"width":1e3'))
    return { project, files, original: { project, manifest } }
  }

  it.each([
    { issue: 'missing file', order: [0] },
    { issue: 'extra file', order: [0, 1, 2] },
    { issue: 'extra duplicate', order: [0, 1, 0] },
    { issue: 'wrong ID', order: [0, 2] },
    { issue: 'duplicate replacing another ID', order: [0, 0] },
  ])('rejects $issue before reading any image bytes', async ({ order }) => {
    const snapshot = fixture()
    const other = { id: 'c'.repeat(64), file: new File(['c'], 'c.png') }
    const choices = [...snapshot.files, other]
    const reads = choices.map(({ file }) => vi.spyOn(file, 'arrayBuffer'))
    const files = order.map((index) => choices[index])
    await expect(packProject({ ...snapshot, files })).rejects.toThrow('项目素材清单与图层引用不符')
    for (const read of reads) expect(read).not.toHaveBeenCalled()
  })

  it('accepts shared sources and unordered files after structured cloning', async () => {
    mockDecode()
    const snapshot = structuredClone(fixture())
    snapshot.files.reverse()
    const packed = await packProject(snapshot)
    const entries = decodeArchive(packed)
    expect(entries.size).toBe(3)
    for (const { id } of snapshot.files) expect(entries.has('assets/' + id)).toBe(true)
    // The compact fixture fits in the current format, so it must upgrade even with original bytes.
    expect(entries.get('project.json')).toEqual(
      prepareManifest({ ...snapshot, original: undefined }),
    )
    const opened = await prepareProject(packed)
    opened.publishAssets()
    expect(opened.project).toEqual({ ...snapshot.project, version: 2 })
    expect(captureProject(opened.project).files).toHaveLength(2)
  })

  it('rejects same-ID bytes that cannot reopen as the referenced source', async () => {
    const snapshot = fixture()
    const wrong = new File(
      [new Uint8Array(snapshot.files[0].file.size)],
      snapshot.files[0].file.name,
      {
        type: snapshot.files[0].file.type,
      },
    )
    const files = [{ ...snapshot.files[0], file: wrong }, snapshot.files[1]]
    await expect(packProject({ ...snapshot, files })).rejects.toThrow('项目图片内容与清单不匹配')
  })

  it('pins the file list before the first asynchronous image read', async () => {
    const snapshot = fixture()
    const expected = snapshot.files.map(({ id }) => 'assets/' + id)
    const expectedManifest = prepareManifest(snapshot)
    const packing = packProject(snapshot)
    snapshot.files.pop()
    snapshot.original?.manifest.fill(0)
    const entries = decodeArchive(await packing)
    expect([...entries.keys()]).toEqual([...expected, 'project.json'])
    expect(entries.get('project.json')).toEqual(expectedManifest)
  })

  if (!compact) return

  it('rejects a V2 manifest supplied as the compact V1 fallback', () => {
    const snapshot = fixture()
    snapshot.original!.manifest = prepareManifest({ ...snapshot, original: undefined })
    expect(() => prepareManifest(snapshot)).toThrow('原始清单版本')
  })

  it.each([
    ['"width":1e3', '"width":999', '项目原始清单与当前项目不符'],
    ['a.png', 'z.png', '项目原始清单素材与文件不符'],
    ['image/png', 'image/webp', '项目原始清单素材与文件不符'],
    [/"size":\d+/, '"size":2', '项目原始清单素材与文件不符'],
  ])('rejects stale compact metadata (%s) before reading bytes', async (from, to, error) => {
    const snapshot = fixture()
    const stale = new TextDecoder().decode(snapshot.original!.manifest).replace(from, to)
    const reads = snapshot.files.map(({ file }) => vi.spyOn(file, 'arrayBuffer'))
    snapshot.original!.manifest = new TextEncoder().encode(stale)
    await expect(packProject(snapshot)).rejects.toThrow(error)
    for (const read of reads) expect(read).not.toHaveBeenCalled()
  })

  it('checks compact manifest size before reading a file', async () => {
    const snapshot = fixture()
    const raw = new TextDecoder().decode(snapshot.original!.manifest)
    snapshot.original!.manifest = new TextEncoder().encode(raw.padEnd(MAX_MANIFEST_BYTES + 1))
    const read = vi.spyOn(snapshot.files[0].file, 'arrayBuffer')
    await expect(packProject(snapshot)).rejects.toThrow('清单条目大小')
    expect(read).not.toHaveBeenCalled()
  })

  it.each([
    [1, MAX_ARCHIVE_BYTES + 1, '条目大小'],
    [4, 1024 ** 3, 'ZIP32'],
  ] as const)('preflights %i compact assets of %i bytes', async (count, size, error) => {
    const read = vi.fn()
    const files = Array.from({ length: count }, (_, i) => ({
      id: i.toString(16).padStart(64, '0'),
      file: Object.defineProperties(new File([], 'a.png'), {
        size: { value: size },
        arrayBuffer: { value: read },
      }),
    }))
    const project = pictures(files.map(({ id }) => id))
    const assets = files.map(({ id }) => ({ id, name: 'a.png', mime: '', size }))
    const manifest = new TextEncoder().encode(
      JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets }),
    )
    await expect(packProject({ project, files, original: { project, manifest } })).rejects.toThrow(
      error,
    )
    expect(read).not.toHaveBeenCalled()
  })
})

it.each(['合成.png', '', '../路径.png'])(
  'keeps original bytes recoverable after releasing the source image (%s)',
  async (name) => {
    mockDecode()
    const pixels = new PNG({ width: 1, height: 1 })
    pixels.data.set([24, 53, 72, 255])
    const bytes = Uint8Array.from(PNG.sync.write(pixels))
    const file = new File([bytes], name, { type: 'image/png' })
    const project: Project = { version: 1, width: 16, height: 16, layers: [] }
    const layer = await importLayer(file, project, 0)
    const snapshot = captureProject({ ...project, layers: [layer, { ...layer, id: 'copy' }] })
    expect(snapshot.files).toHaveLength(1)
    const packing = packProject(snapshot)
    collect(new Set())
    expect(() => getAsset(layer.assetId!)).toThrow('找不到图片素材')
    const restored = await prepareProject(await packing)
    expect(restored.project).toEqual({ ...snapshot.project, version: 2 })
    restored.publishAssets()
    const original = getAsset(layer.assetId!).file
    expect(original.name).toBe(name === '合成.png' ? name : '未命名图片')
    expect(layer.name).toBe(original.name)
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(bytes)
  },
)

it.each([undefined, 0, 4, '2', null])(
  'rejects unsupported version %s on direct encode',
  async (version) => {
    const project = Object.assign(pictures([]), { version })
    await expect(encodeProject(project)).rejects.toThrow('不支持此项目文档版本')
  },
)

it('opens a legacy V1 archive, keeps its pixels, and writes a V2 archive on resave', async () => {
  mockDecode()
  const pixels = new PNG({ width: 1, height: 1 })
  pixels.data.set([24, 53, 72, 255])
  const body = Uint8Array.from(PNG.sync.write(pixels))
  const id = createHash('sha256').update(body).digest('hex')
  const project = pictures([id])
  const legacyManifest = new TextEncoder().encode(
    JSON.stringify({
      format: 'pixel-studio',
      formatVersion: 1,
      project,
      assets: [{ id, name: 'legacy.png', mime: 'image/png', size: body.length }],
    }),
  )
  const legacyArchive = encodeArchive(
    new Map([
      ['project.json', legacyManifest],
      ['assets/' + id, body],
    ]),
  )

  const opened = await prepareProject(legacyArchive)
  expect(opened.project.version).toBe(2)
  opened.publishAssets()
  const saved = await packProject(captureProject(opened.project))
  const entries = decodeArchive(saved)
  const manifest = JSON.parse(new TextDecoder().decode(entries.get('project.json')!)) as {
    formatVersion: number
    project: Project
  }
  expect(manifest.formatVersion).toBe(2)
  expect(manifest.project.version).toBe(2)
  expect(entries.get('assets/' + id)).toEqual(body)

  const reopened = await prepareProject(saved)
  expect(reopened.project).toEqual(opened.project)
})

it('enforces the ZIP32 entry count without allocating image data', () => {
  const entries = new Map([['project.json', { byteLength: 1 }]])
  for (let i = 1; i < 0xfffe; i++) {
    entries.set('assets/' + i.toString(16).padStart(64, '0'), { byteLength: 1 })
  }
  expect(() => archiveLayout(entries)).not.toThrow()
  entries.set('thumbnail.webp', { byteLength: 1 })
  expect(() => archiveLayout(entries)).toThrow('条目数量')
})

it('copies each source immediately and checks the planned entry sizes and completeness', () => {
  const writer = createArchiveWriter(new Map([['project.json', { byteLength: 1 }]]))
  expect(() => writer.finish()).toThrow('不完整')
  expect(() => writer.append('project.json', new Uint8Array(2))).toThrow('不符')
  const bytes = Uint8Array.of(7)
  writer.append('project.json', bytes)
  bytes[0] = 9
  expect(() => writer.append('project.json', bytes)).toThrow('不符')
  expect(decodeArchive(writer.finish()).get('project.json')).toEqual(Uint8Array.of(7))
})

// Simulate a small container for failure and rollback coverage without allocating GiBs.
vi.mock('./limits', () => ({ MAX_MANIFEST_BYTES: 4 * 1024 * 1024, MAX_LAYERS: 10_000 }))
