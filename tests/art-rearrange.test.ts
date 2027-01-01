import { PNG } from 'pngjs'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { collect, importLayer } from '../src/assets'
import { startPreset } from '../src/core/presetEdit'
import { draftProject, onEditError, useEditor } from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { ArtLayoutOptions, Layer, Project } from '../src/model'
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
const options: ArtLayoutOptions = { mode: 'stack', tilt: 23, spread: 67, seed: 42 }
const slots = [
  { id: 'left', frame: { left: 0, top: 0, right: 150, bottom: 160 } },
  { id: 'right', frame: { left: 160, top: 0, right: 320, bottom: 160 } },
]

function load(project: Project, ids = ['high', 'low']) {
  get().loadProject(validateProject(project))
  get().selectMany(ids)
}

async function photo(id: string, blue: number) {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([10, 20, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${id}.png`, { type: 'image/png' })
  return {
    ...(await importLayer(file, get().project, 0)),
    id,
    x: blue,
    y: 30,
    width: 83,
    height: 51,
  }
}

beforeEach(async () => {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  const low: Layer = {
    ...(await photo('low', 40)),
    opacity: 0.6,
    flipX: true,
    crop: { x: 0.1, y: 0.2, width: 0.8, height: 0.7 },
    mask: 'ellipse',
    innerZoom: 1.5,
    innerX: 0.125,
    decoration: { borderWidth: 3, padding: 5, shadow: true, shadowX: -7 },
    adjustments: { exposure: 25, saturation: -12 },
    redactions: [
      {
        id: 'cover',
        kind: 'brush',
        points: [{ x: 0.3, y: 0.5 }],
        effect: 'solid',
        color: '#123456',
        brushSize: 10,
        strength: 8,
        layerState: { locked: true, hidden: true },
      },
    ],
  }
  const high = { ...(await photo('high', 180)), width: 43, rotation: -70 }
  const gap = { ...makeMarker(defaultMarker, 1, { x: 20, y: 20 }), id: 'gap' }
  const layers = [{ ...high, id: 'bottom' }, low, gap, high, { ...high, id: 'top' }]
  load({ version: 2, width: 960, height: 640, layers })
})

afterEach(() => {
  get().reset()
  collect(new Set())
  vi.unstubAllGlobals()
})

it.each(['stack', 'focus'] as const)(
  'only changes selected geometry and depth in one %s step',
  (mode) => {
    const { project, view } = get()
    const original = structuredClone(project)
    const selection = { selectedIds: ['high', 'low'], selectedId: 'low' }
    const command = { ...options, mode }
    const publish = vi.fn()
    onTestFinished(useEditor.subscribe(publish))
    expect(get().rearrangeArt(command)).toBe(true)
    const result = get().project
    expect(result).toEqual({ ...original, layers: result.layers })
    expect(result.layers).toHaveLength(5)
    for (const i of [0, 2, 4]) expect(result.layers[i]).toBe(project.layers[i])
    const moved = [result.layers[1], result.layers[3]]
    expect(moved.map((l) => l.id).sort()).toEqual(selection.selectedIds)
    for (const layer of moved) {
      const old = original.layers.find((l) => l.id === layer.id)!
      const { x, y, width, height, rotation } = layer
      expect(layer).toEqual({ ...old, x, y, width, height, rotation })
      expect(width / height).toBeCloseTo(old.width / old.height, 10)
      expect(Math.abs(rotation)).toBeLessThanOrEqual(command.tilt)
      expect([x, y]).not.toEqual([old.x, old.y])
    }
    expect(get()).toMatchObject({ ...selection, view, canUndo: true, dirty: true })
    expect(draftProject()).toBe(result)
    expect(get().rearrangeArt({ ...command })).toBe(false)
    expect(publish).toHaveBeenCalledTimes(1)
    get().undo()
    expect(get().project).toBe(project)
    expect(project).toEqual(original)
    expect(get()).toMatchObject({ ...selection, canUndo: false, canRedo: true, dirty: false })
    expect(draftProject()).toBeNull()
    get().redo()
    expect(get().project).toBe(result)
    expect(get()).toMatchObject({ ...selection, canRedo: false })
    load(project, ['low', 'high'])
    expect(get().rearrangeArt(command)).toBe(true)
    expect(get().project).toEqual(result)
  },
)

function withPreset() {
  const [bottom, low, gap, high, top] = get().project.layers
  const { parent } = startPreset([bottom, top], ['bottom', 'top'], slots)
  load({ ...get().project, version: 3, layers: [low, gap, parent, high] })
  return parent
}

it.each([
  {
    side: 800,
    seed: 50,
    first: { width: 100, height: 100 },
    second: { width: 1, height: 0.7502872270387239 },
  },
  { side: 844, seed: 1, first: { width: 2500, height: 1521 }, second: { width: 80, height: 60 } },
  {
    side: 800,
    seed: 1,
    first: { width: 11, height: 10, crop: { x: 0, y: 0, width: 6.544567212581745e-7, height: 1 } },
    second: { width: 80, height: 60 },
  },
])(
  'replays focus without changing sides, history or crop limits: %j',
  ({ side, seed, first, second }) => {
    const { project } = get()
    const base = project.layers[3]
    const layers = [
      { ...base, id: 'a', ...first },
      { ...base, id: 'b', ...second },
    ]
    load({ ...project, width: side, height: side, layers }, ['a', 'b'])
    const errors = vi.fn()
    onTestFinished(onEditError(errors))
    const command = { mode: 'focus', seed, tilt: 0, spread: 50 } as const
    expect(get().rearrangeArt(command)).toBe(true)
    expect(get().patch('b', { x: 1 })).toBe(true)
    const redo = get().project
    get().undo()
    reject(command)
    expect(errors).not.toHaveBeenCalled()
    get().redo()
    expect(get().project).toBe(redo)
  },
)

it('round-trips V3 with the unselected preset in place and repeats the command after reopening', async () => {
  const parent = withPreset()
  expect(get().rearrangeArt(options)).toBe(true)
  const result = get().project
  expect(result.layers[2]).toBe(parent)
  const reopened = await prepareProject(await encodeProject(result), 'editor')
  reopened.publishAssets()
  expect(reopened.formatVersion).toBe(3)
  expect(reopened.project).toEqual(result)
  load(reopened.project)
  expect(get().rearrangeArt(options)).toBe(false)
  expect(get().canUndo).toBe(false)
  expect(draftProject()).toBeNull()
})

// A same-length marker move leaves room for redo even at the exact manifest limit.
function preservesRedo(check: () => void) {
  expect(get().patch('gap', { x: 21 })).toBe(true)
  const redo = get().project
  get().undo()
  check()
  get().redo()
  expect(get().project).toBe(redo)
}

function reject(command = options) {
  const state = get()
  const draft = draftProject()
  expect(state.rearrangeArt(command)).toBe(false)
  expect(get()).toBe(state)
  expect(draftProject()).toBe(draft)
}

it('accepts 100, keeps a shuffled stack stable for the same seed, and refuses 101', () => {
  const { project } = get()
  const photos = Array.from({ length: 101 }, (_, i) => ({ ...project.layers[3], id: `p${i}` }))
  const ids = photos.map((photo) => photo.id)
  load({ ...project, layers: [project.layers[2], ...photos] }, ids)
  preservesRedo(() => reject())
  get().undo()
  const selected = ids.slice(0, 100).reverse()
  get().selectMany(selected)
  const orders = new Set<string>()
  for (const seed of [0, 0xffffffff, 42]) {
    const command = { ...options, seed }
    expect(get().rearrangeArt(command)).toBe(true)
    const order = get()
      .project.layers.slice(1, 101)
      .map((l) => l.id)
    orders.add(order.join(','))
    expect(new Set(order)).toEqual(new Set(selected))
    expect(get().project.layers[101]).toBe(photos[100])
    expect(get().selectedIds).toEqual(selected)
    reject({ ...command })
    get().undo()
    expect(get().canUndo).toBe(false)
  }
  expect(orders.size).toBeGreaterThan(1)
})

it('refuses invalid parameters, empty, single and mixed selections without losing redo', () => {
  preservesRedo(() => {
    for (const change of [
      { mode: 'grid' },
      { tilt: -1 },
      { tilt: 46 },
      { tilt: NaN },
      { spread: -1 },
      { spread: 101 },
      { spread: Infinity },
      { seed: -1 },
      { seed: 0x100000000 },
      { seed: 1.5 },
    ])
      reject({ ...options, ...change } as ArtLayoutOptions)
    for (const ids of [[], ['low'], ['low', 'gap', 'high']]) {
      get().selectMany(ids)
      reject()
    }
  })
})

it.each([{ locked: true }, { visible: false }, { groupId: 'pair' }])(
  'refuses a blocked selection: %o',
  (flags) => {
    const { project } = get()
    const layers = project.layers.map((l) => (l.id === 'low' ? { ...l, ...flags } : l))
    load({ ...project, layers })
    preservesRedo(() => reject())
  },
)

it('keeps preset creation and a mixed selection containing a preset intact', () => {
  const parent = withPreset()
  preservesRedo(() => {
    expect(get().beginPreset(slots)).toBe(true)
    reject()
    get().exitPreset()
    get().selectMany(['low', parent.id, 'high'])
    reject()
  })
})

it('rejects geometry growth past a simulated 4 MiB manifest and preserves the redo branch', () => {
  const source = structuredClone(get().project)
  const bytes = (p: Project) => measureManifest(captureProject(p)).size.manifestBytes
  expect(get().rearrangeArt(options)).toBe(true)
  const padding = MAX_MANIFEST_BYTES - bytes(source)
  expect(bytes(get().project) + padding).toBeGreaterThan(MAX_MANIFEST_BYTES)
  source.layers[0].name += 'x'.repeat(padding)
  expect(bytes(source)).toBe(MAX_MANIFEST_BYTES)
  load(source)
  const errors = vi.fn()
  onTestFinished(onEditError(errors))
  preservesRedo(() => reject())
  expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('清单条目大小'))
})
