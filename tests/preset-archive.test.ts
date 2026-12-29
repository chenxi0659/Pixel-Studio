import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collect, getAsset } from '../src/assets'
import { collectAssetIds, imageOwners, isImageLayer, layerKind } from '../src/core/references'
import type { Layer, PresetMask, PresetWindow, Project, ProjectV3, Redaction } from '../src/model'
import { captureProject, encodeProject, prepareProject } from '../src/project'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { checkEdit, warmProject } from '../src/project/budget'
import { parseManifest } from '../src/project/manifest'
import { packProject } from '../src/project/pack'
import { validateProject } from '../src/project/schema'

function png(name: string, blue: number) {
  const pixels = new PNG({ width: 1, height: 1 })
  pixels.data.set([16, 88, blue, 255])
  const bytes = Uint8Array.from(PNG.sync.write(pixels))
  const id = createHash('sha256').update(bytes).digest('hex')
  const meta = { id, name, mime: 'image/png', size: bytes.length }
  return { id, bytes, meta, path: `assets/${id}` }
}

const shared = png('合照.png', 20)
const backdrop = png('背景.png', 130)
const sources = [shared, backdrop]
const files = () =>
  sources.map(({ id, bytes, meta }) => ({
    id,
    file: new File([bytes], meta.name, { type: meta.mime }),
  }))

type Picture = PresetWindow['image'] & { redactions: Redaction[] }

function photo(id: string, assetId = shared.id): Picture {
  const paint = { effect: 'solid' as const, color: '#123456', strength: 18, brushSize: 14 }
  return {
    id,
    assetId,
    name: '原图',
    x: 100,
    y: 60,
    width: 200,
    height: 200,
    rotation: 0,
    opacity: 1,
    visible: true,
    redactions: [
      { ...paint, id: 'z', kind: 'rect', rect: { x: 0.2, y: 0.3, width: 0.4, height: 0.1 } },
      { ...paint, id: 'a', kind: 'brush', points: [{ x: 0.76, y: 0.34 }] },
    ],
  }
}

// Independent of the draft builder, bounds calculator, migration and project writer.
function fixture(suffix = '') {
  const right = photo('right' + suffix)
  Object.assign(right, {
    x: 135.5,
    y: 48,
    rotation: -32,
    flipX: true,
    crop: { x: 0.12, y: 0.25, width: 0.5, height: 0.7 },
    mask: 'ellipse',
    maskAngle: 73,
    innerZoom: 1.25,
    innerX: 0.125,
    innerY: -0.05,
    adjustments: { temperature: -25 },
    decoration: { borderWidth: 2 },
  })
  right.redactions[0].layerState = { hidden: true }
  const left = { ...photo('left' + suffix), x: 35, flipY: true, rotation: 90, opacity: 0.8 }
  const background = photo('bg' + suffix, backdrop.id)
  background.redactions[1].layerState = { locked: true }
  const windows: PresetWindow[] = [
    { id: 'z', frame: { left: 80, top: 10, right: 190, bottom: 100 }, image: right },
    { id: 'a', frame: { left: -10, top: 20, right: 80, bottom: 110 }, image: left },
  ]
  const preset: PresetMask = {
    x: 25.5,
    y: -7.25,
    scale: 1.5,
    backgroundFrame: { left: 0, top: 0, right: 200, bottom: 120 },
    background: { kind: 'image', image: background },
    windows,
  }
  // The two touching windows span [-10,190] × [10,110], distinct from the fixed background.
  const parent: Layer & { preset: PresetMask } = {
    id: 'mask' + suffix,
    name: '双窗',
    preset,
    x: 160.5,
    y: 82.75,
    width: 300,
    height: 150,
    rotation: 0,
    opacity: 0.75,
    visible: true,
  }
  const project: ProjectV3 = { version: 3, width: 640, height: 480, layers: [parent] }
  return { project, parent, preset, windows, right, left, background }
}

function manifest(project: Project, assets = sources) {
  return {
    format: 'pixel-studio',
    formatVersion: project.version,
    redactionLayers: 1,
    project,
    assets: assets.map((source) => source.meta),
  }
}

const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))

function archive(value: unknown, assets = sources) {
  const entries = new Map<string, Uint8Array>([['project.json', json(value)]])
  for (const { path, bytes } of assets) entries.set(path, bytes)
  return encodeArchive(entries)
}

const decode = vi.fn(async () => {})
beforeEach(() => {
  decode.mockClear()
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      decode = decode
    },
  )
})

afterEach(() => {
  collect(new Set())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('V3 preset references and archives', () => {
  it('collects nested images once even under a hidden locked parent', () => {
    const { parent, project, background, right, left } = fixture()
    parent.visible = false
    parent.locked = true
    expect(layerKind(parent)).toBe('preset')
    expect(isImageLayer(parent)).toBe(false)
    expect(layerKind({ ...parent, assetId: shared.id })).toBeNull()
    expect(imageOwners(parent)).toEqual([background, right, left])
    const retained = new Set(['prior'])
    collectAssetIds(project.layers, retained)
    expect([...retained]).toEqual(['prior', backdrop.id, shared.id])
  })

  it('reopens manual and cloned worker saves with both originals, local state and poses intact', async () => {
    const { project } = fixture()
    const opened = await prepareProject(archive(manifest(project)))
    expect(opened.formatVersion).toBe(3)
    expect(opened.project).toEqual(project)
    expect(decode).toHaveBeenCalledTimes(2)
    for (const { id } of sources) expect(() => getAsset(id)).toThrow()
    opened.publishAssets()
    const worker = structuredClone(captureProject(opened.project))
    expect(worker.files.map(({ id }) => id).sort()).toEqual([shared.id, backdrop.id].sort())
    worker.files.reverse()
    const saved = await encodeProject(opened.project)
    collect(new Set())
    for (const bytes of [saved, await packProject(worker)]) {
      const entries = decodeArchive(bytes)
      expect(entries.size).toBe(3)
      for (const source of sources) expect(entries.get(source.path)).toEqual(source.bytes)
      const raw = entries.get('project.json')!
      expect(JSON.parse(new TextDecoder().decode(raw))).toMatchObject({
        formatVersion: 3,
        redactionLayers: 1,
        project,
      })
      expect(parseManifest(raw).project).toEqual(project)
      const reopened = await prepareProject(bytes)
      expect(reopened.project).toEqual(project)
      reopened.publishAssets.discard()
    }
  })

  it.each(['window', 'background'])('marks V3 state held only by a %s image', async (owner) => {
    const { project, right, background } = fixture()
    if (owner === 'window') delete background.redactions[1].layerState
    else delete right.redactions[0].layerState
    const packed = await packProject({ project, files: files() })
    const raw = decodeArchive(packed).get('project.json')!
    expect(JSON.parse(new TextDecoder().decode(raw))).toHaveProperty('redactionLayers', 1)
    expect(parseManifest(raw).project).toEqual(project)
  })

  it('allows local window and region IDs to repeat across owners, preserving stack order', () => {
    const { project, parent } = fixture()
    const other = fixture('-other').parent
    parent.preset = { ...parent.preset, background: { kind: 'transparent' } }
    other.preset = { ...other.preset, background: { kind: 'solid', color: '#04a8ff' } }
    project.layers.push(photo('ordinary'), other)
    const opened = parseManifest(json(manifest(project, [shared])))
    expect(opened.project).toEqual(project)
    expect([...opened.assets.keys()]).toEqual([shared.id])
  })

  it('accepts 100 touching windows but rejects 101 with the same outer bounds', () => {
    const { project, parent, preset } = fixture()
    const windows = Array.from({ length: 100 }, (_, i) => ({
      id: `slot-${i}`,
      frame: { left: 2 * i - 10, top: 10, right: 2 * i - 8, bottom: 110 },
      image: photo(`photo-${i}`),
    }))
    parent.preset = { ...preset, windows }
    expect(parseManifest(json(manifest(project))).project).toEqual(project)
    windows[0].frame.right = -9
    windows.push({
      id: 'extra',
      frame: { left: -9, top: 10, right: -8, bottom: 110 },
      image: photo('extra-photo'),
    })
    expect(() => parseManifest(json(manifest(project)))).toThrow()
  })

  it('strips unmarked redaction state on the stack, in a window and on the background', () => {
    const { project, right, background } = fixture()
    const ordinary = photo('ordinary')
    ordinary.redactions[0].layerState = { hidden: true, locked: true }
    project.layers.push(ordinary)
    const unmarked = json({ ...manifest(project), redactionLayers: undefined })
    delete ordinary.redactions[0].layerState
    delete right.redactions[0].layerState
    delete background.redactions[1].layerState
    expect(parseManifest(unmarked).project).toEqual(project)
    expect(() => parseManifest(json({ ...manifest(project), redactionLayers: 2 }))).toThrow()
  })

  it.each([
    [1, false],
    [2, false],
    [2, true],
  ] as const)('strips V%i preset extensions (marked: %s)', async (version, marked) => {
    const ordinary = photo('old')
    ordinary.redactions[0].layerState = { hidden: true, locked: true }
    const old: Project = {
      version,
      width: 640,
      height: 480,
      layers: [{ ...ordinary, preset: fixture().preset }],
    }
    const input = { ...manifest(old, [shared]), redactionLayers: marked ? 1 : undefined }
    const opened = await prepareProject(archive(input, [shared]))
    if (!marked) delete ordinary.redactions[0].layerState
    const expected = { ...old, version: 2, layers: [ordinary] }
    expect(opened.formatVersion).toBe(version)
    expect(opened.project).toEqual(expected)
    opened.publishAssets()
    const saved = decodeArchive(await encodeProject(opened.project))
    expect(saved.has(backdrop.path)).toBe(false)
    const raw = JSON.parse(new TextDecoder().decode(saved.get('project.json')!))
    expect(raw).toMatchObject({ formatVersion: 2 })
    expect(raw.project).toEqual(expected)
  })

  it.each([1, 2] as const)('rejects V%i/V3 mismatches and legacy presets', (version) => {
    const { project } = fixture()
    const ordinary = { ...project, layers: [photo('old')] }
    const v3 = { ...manifest(ordinary, [shared]), redactionLayers: undefined }
    expect(() => parseManifest(json({ ...v3, formatVersion: version }))).toThrow('版本不匹配')
    const old = { ...ordinary, version }
    expect(() => parseManifest(json({ ...v3, project: old }))).toThrow('版本不匹配')
    const invalid = { ...manifest({ ...project, version }), redactionLayers: undefined }
    expect(() => parseManifest(json(invalid))).toThrow()
    expect(() => validateProject({ ...project, version })).toThrow()
  })
})

describe('damaged preset input', () => {
  it.each([
    ['window', 'points'],
    ['window', 'redactions'],
    ['background', 'points'],
    ['background', 'redactions'],
  ])('refuses holes in %s %s before committing or serializing them as null', async (owner, key) => {
    const base = fixture().project
    warmProject({ project: base, files: files() })
    const { project, right, background } = fixture()
    const regions = (owner === 'window' ? right : background).redactions
    if (key === 'redactions') regions.length++
    else {
      const brush = regions[1]
      if (brush.kind !== 'brush') throw Error('缺少画笔打码')
      brush.points.length++
    }
    const snapshot = structuredClone({ project, files: files() })
    const reads = snapshot.files.map(({ file }) => vi.spyOn(file, 'arrayBuffer'))
    expect(() => checkEdit(base, snapshot.project, () => snapshot)).toThrow('无效或重复图层')
    await expect(packProject(snapshot)).rejects.toThrow('无效或重复图层')
    for (const read of reads) expect(read).not.toHaveBeenCalled()
  })

  it.each([999999990, -999999990])(
    'requires reduced rotation only inside presets (%i°)',
    async (angle) => {
      const { project, right } = fixture()
      Object.assign(right, {
        rotation: angle,
        width: 6000,
        height: 100,
        innerZoom: 1,
        crop: { x: 0.1, y: 0, width: 0.00001, height: 1 },
      })
      const standalone = { ...right, id: 'standalone' }
      for (const version of [1, 2] as const) {
        const ordinary = { ...project, version, layers: [standalone] }
        const data = { ...manifest(ordinary, [shared]), redactionLayers: undefined }
        expect(parseManifest(json(data)).project.layers[0].rotation).toBe(angle)
      }
      expect(() => parseManifest(json(manifest(project)))).toThrow()
      await expect(packProject({ project, files: files() })).rejects.toThrow()
      right.rotation = angle % 360
      project.layers.push(standalone)
      expect(parseManifest(json(manifest(project))).project).toEqual(project)
    },
  )

  it('rejects missing, substituted and duplicate source records before reading bytes', async () => {
    const { project, right } = fixture()
    const [a, b] = files()
    const reads = [a, b].map(({ file }) => vi.spyOn(file, 'arrayBuffer'))
    for (const assets of [[shared], [backdrop], [shared, shared], [shared, png('other.png', 44)]]) {
      expect(() => parseManifest(json(manifest(project, assets)))).toThrow()
    }
    for (const entries of [[a], [b], [a, a]]) {
      await expect(packProject({ project, files: entries })).rejects.toThrow()
    }
    await expect(prepareProject(archive(manifest(project), [shared]))).rejects.toThrow('素材缺失')
    right.assetId = 'f'.repeat(64)
    expect(() => parseManifest(json(manifest(project)))).toThrow('素材清单')
    await expect(packProject({ project, files: [a, b] })).rejects.toThrow('素材清单')
    for (const read of reads) expect(read).not.toHaveBeenCalled()
    expect(decode).not.toHaveBeenCalled()
  })

  it('releases a staged window source if the later background has the wrong contents', async () => {
    const { project } = fixture()
    const damaged = backdrop.bytes.slice()
    damaged[damaged.length - 1] ^= 1
    const input = archive(manifest(project), [shared, { ...backdrop, bytes: damaged }])
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    await expect(prepareProject(input)).rejects.toThrow('项目图片内容与清单不匹配')
    expect(decode).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledTimes(1)
    for (const { id } of sources) expect(() => getAsset(id)).toThrow()
  })

  it.each(['window', 'background'])('rejects a %s cycle before JSON encoding', async (owner) => {
    const { project, parent, windows, preset } = fixture()
    Object.assign(owner === 'window' ? windows[0] : preset.background, { image: parent })
    const cyclic = structuredClone(project)
    // A stack overflow or JSON.stringify's circular-object TypeError is not validation.
    expect(() => validateProject(cyclic)).toThrow(expect.objectContaining({ name: 'Error' }))
    await expect(packProject({ project: cyclic, files: files() })).rejects.toMatchObject({
      name: 'Error',
    })
  })

  const cases: [string, (sample: ReturnType<typeof fixture>) => void][] = [
    ['a second parent payload', ({ parent }) => (parent.assetId = shared.id)],
    ['parent redactions', ({ parent, right }) => (parent.redactions = right.redactions)],
    ['a grouped parent', ({ parent }) => (parent.groupId = 'g')],
    ['a grouped window image', ({ left }) => (left.groupId = 'g')],
    ['a grouped background', ({ background }) => (background.groupId = 'g')],
    ['a full positive background turn', ({ background }) => (background.rotation = 360)],
    ['a full negative background turn', ({ background }) => (background.rotation = -360)],
    ['a window sharing the parent ID', ({ right, parent }) => (right.id = parent.id)],
    ['duplicate window IDs', ({ windows }) => Object.assign(windows[1], { id: windows[0].id })],
    ['duplicate picture IDs', ({ left, right }) => (left.id = right.id)],
    ['a background sharing a picture ID', ({ background, left }) => (background.id = left.id)],
    ['an earlier top-level owner', ({ project, right }) => project.layers.unshift(photo(right.id))],
    ['a later owner', ({ project, background }) => project.layers.push(photo(background.id))],
    [
      'a child owned by two parents',
      ({ project, left }) => {
        const other = fixture('-other')
        other.right.id = left.id
        project.layers.push(other.parent)
      },
    ],
    ['a repeated region ID', ({ right }) => (right.redactions[1].id = right.redactions[0].id)],
    [
      'a non-boolean flag',
      ({ background }) => Object.assign(background.redactions[1].layerState!, { locked: 1 }),
    ],
    ['a missing window image', ({ windows }) => Reflect.deleteProperty(windows[0], 'image')],
    ['a missing background', ({ preset }) => Reflect.deleteProperty(preset.background, 'image')],
    [
      'a nested window preset',
      ({ windows }) => Object.assign(windows[1], { image: fixture('-inner').parent }),
    ],
    [
      'a nested background preset',
      ({ preset }) => Object.assign(preset.background, { image: fixture('-inner').parent }),
    ],
    [
      'a transparent background still owning an image',
      ({ preset }) => Object.assign(preset.background, { kind: 'transparent' }),
    ],
    [
      'a malformed solid color',
      ({ parent }) => {
        parent.preset = { ...parent.preset, background: { kind: 'solid', color: '#xx0000' } }
      },
    ],
    ['a rotated parent', ({ parent }) => (parent.rotation = 5)],
    ['a stale horizontal centre', ({ parent }) => parent.x++],
    ['a stale vertical centre', ({ parent }) => parent.y--],
    ['a stale width', ({ parent }) => parent.width++],
    ['a stale height', ({ parent }) => parent.height--],
    ['a collapsed scale', ({ preset }) => Object.assign(preset, { scale: 0 })],
    ['an empty background', ({ preset }) => Object.assign(preset.backgroundFrame, { right: 0 })],
    ['overlapping windows', ({ windows }) => Object.assign(windows[1].frame, { right: 80.5 })],
    ['a subpixel window', ({ windows }) => Object.assign(windows[1].frame, { right: -9.5 })],
    [
      'one window',
      ({ windows }) => {
        windows.pop()
        Object.assign(windows[0].frame, { left: -10, bottom: 110 })
      },
    ],
    ['a valid crop that restores wider than 1e9', ({ right }) => (right.crop!.width = 1e-8)],
    ['an unrepresentable detached border', ({ right }) => (right.decoration!.borderWidth = 100)],
    ['loss of inverse-coordinate precision', ({ left }) => (left.width = 1e-12)],
  ]

  it.each(cases)('rejects %s in a manifest and a worker snapshot', async (_, damage) => {
    const sample = fixture()
    damage(sample)
    const { project } = sample
    expect(() => validateProject(project)).toThrow(expect.objectContaining({ name: 'Error' }))
    expect(() => parseManifest(json(manifest(project)))).toThrow()
    await expect(packProject({ project, files: files() })).rejects.toThrow()
  })
})
