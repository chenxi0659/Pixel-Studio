import { PNG } from 'pngjs'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { collect, importLayer } from '../src/assets'
import { artLayout } from '../src/core/artLayout'
import { artRecipes, isArtRecipe, stylePhotos } from '../src/core/artRecipe'
import { draftProject, onEditError, useEditor } from '../src/core/store'
import { normalizeDecoration } from '../src/decoration'
import type { ArtRecipe, Layer, Project } from '../src/model'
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
const torn = artRecipes.find(({ recipe }) => recipe.frame === 'torn')!.recipe
const seed = 42

it('supplies three named frame recipes, with and without shadows and tape', () => {
  expect(
    artRecipes.map(({ name, recipe }) => [name, recipe.frame, recipe.shadow, recipe.tape]),
  ).toEqual([
    ['拍立得', 'instant', true, false],
    ['胶片', 'film', false, false],
    ['撕纸', 'torn', true, true],
  ])
  for (const { recipe } of artRecipes) expect(isArtRecipe(recipe)).toBe(true)
})

it('requires complete visual rules and rejects source references, seeds and malformed values', () => {
  expect(
    isArtRecipe({ ...torn, color: '#ABC123', tilt: 45, spread: 0, overlap: 100, variation: 0 }),
  ).toBe(true)
  for (const key of Object.keys(torn)) {
    const partial: Record<string, unknown> = { ...torn }
    delete partial[key]
    expect(isArtRecipe(partial), key).toBe(false)
  }
  for (const value of [null, [], 'torn', Object.create(torn)])
    expect(isArtRecipe(value)).toBe(false)
  for (const change of [
    { assetId: 'a'.repeat(64) },
    { seed },
    { mode: 'grid' },
    { frame: 'other' },
    { color: '#fff' },
    { color: '#00112g' },
    { color: 123456 },
    { shadow: 1 },
    { tape: 'false' },
    { tilt: 46 },
    { spread: -1 },
    { spread: '50' },
    { overlap: 101 },
    { overlap: NaN },
    { variation: 0.5 },
    { variation: Infinity },
  ]) {
    const invalid = { ...torn, ...change }
    expect(isArtRecipe(invalid), JSON.stringify(change)).toBe(false)
    expect(() => stylePhotos([], get().project, invalid as ArtRecipe)).toThrow(/风格参数/)
  }
})

function load(project: Project) {
  get().loadProject(validateProject(project))
  get().selectMany(['high', 'low'])
}

async function photo(id: string, blue: number) {
  const png = new PNG({ width: 1, height: 1 })
  png.data.set([10, 20, blue, 255])
  const file = new File([Uint8Array.from(PNG.sync.write(png))], `${id}.png`, { type: 'image/png' })
  return { ...(await importLayer(file, get().project, 0)), id, width: 100, height: 100 }
}

// With zero tilt we can measure actual intersection, including when the main picture is larger.
function intersection([a, b]: Layer[]) {
  const span = (x: number, w: number, y: number, h: number) =>
    Math.max(0, Math.min(x + w / 2, y + h / 2) - Math.max(x - w / 2, y - h / 2))
  return span(a.x, a.width, b.x, b.width) * span(a.y, a.height, b.y, b.height)
}

describe('art style commands', () => {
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
      width: 150,
      opacity: 0.6,
      flipY: true,
      crop: { x: 0.1, y: 0.2, width: 0.8, height: 0.7 },
      mask: 'ellipse',
      innerZoom: 1.5,
      innerX: 0.1,
      adjustments: { exposure: 50, temperature: -24 },
      redactions: [
        {
          id: 'cover',
          kind: 'rect',
          rect: { x: 0.2, y: 0.3, width: 0.2, height: 0.4 },
          effect: 'solid',
          color: '#112233',
          brushSize: 16,
          strength: 8,
          layerState: { hidden: true, locked: true },
        },
      ],
      // This decoration would not fit the board if the layout ran before replacement.
      decoration: { background: 'gradient', padding: 512, borderWidth: 4, radius: 8, shadowX: -20 },
    }
    const high = await photo('high', 160)
    const gap = { ...high, id: 'gap', x: 10, decoration: { radius: 14 } }
    load({ version: 2, width: 960, height: 640, layers: [low, gap, high] })
  })

  afterEach(() => {
    get().reset()
    collect(new Set())
    vi.unstubAllGlobals()
  })

  it('scales the frame to both board size and photo count, within decoration limits', () => {
    const photos = Array.from({ length: 100 }, (_, i) => ({
      ...get().project.layers[2],
      id: `p${i}`,
    }))
    const frame = (size: number, count: number) => {
      const board = { ...get().project, width: size, height: size }
      return stylePhotos(photos.slice(0, count), board, torn)[0].decoration
    }
    expect(frame(1, 2).padding).toBe(1)
    expect(frame(1000, 2).padding).toBe(30)
    expect(frame(1000, 100).padding).toBe(8)
    expect(frame(5000, 2)).toMatchObject({ padding: 150, shadowBlur: 60 })
  })

  it.each(['stack', 'focus'] as const)('%s separates overlap from size variation', (mode) => {
    const board = { ...get().project, width: 1000, height: 1000 }
    const squares = Array.from({ length: 6 }, (_, i) => ({ ...board.layers[2], id: `p${i}` }))
    const options = { mode, seed, tilt: 0, spread: 50 }
    const photos = stylePhotos(squares, board, { ...torn, mode, shadow: false })
    const layout = (overlap: number, variation: number) =>
      artLayout(photos, board, { ...options, overlap, variation })
    expect(artLayout(photos, board, options)).toEqual(layout(50, 30))
    const loose = layout(0, 0)
    const dense = layout(100, 0)
    const varied = layout(0, 100)
    expect(intersection(dense)).toBeGreaterThan(intersection(loose))
    const sizes = (layers: Layer[]) =>
      new Set(layers.slice(mode === 'focus' ? 1 : 0).map((l) => l.width))
    expect(sizes(loose).size).toBe(1)
    expect(sizes(varied).size).toBeGreaterThan(1)
    if (mode === 'focus') {
      expect(dense[0]).toEqual(loose[0])
      expect(varied[0]).toEqual(loose[0])
    }
    for (const bad of [-1, 101, 0.5, NaN]) {
      expect(() => layout(bad, 0)).toThrow(/参数/)
      expect(() => layout(0, bad)).toThrow(/参数/)
    }
  })

  it.each(artRecipes)('applies $name to selected pictures in one reversible step', ({ recipe }) => {
    const { project } = get()
    const before = structuredClone(project)
    const publish = vi.fn()
    onTestFinished(useEditor.subscribe(publish))
    expect(get().applyArtStyle(recipe, seed)).toBe(true)
    const result = get().project
    expect(result).toStrictEqual({ ...before, layers: result.layers })
    expect(result.layers[1]).toBe(project.layers[1])
    const photos = stylePhotos([before.layers[0], before.layers[2]], before, recipe)
    const selected = [result.layers[0], result.layers[2]]
    expect(result.layers).toHaveLength(3)
    expect(selected).toEqual(artLayout(photos, before, { ...recipe, seed }))
    for (const layer of selected) {
      const old = before.layers.find((l) => l.id === layer.id)!
      const { x, y, width, height, rotation, decoration } = layer
      expect(layer).toStrictEqual({ ...old, x, y, width, height, rotation, decoration })
      expect([x, y]).not.toEqual([old.x, old.y])
      expect(normalizeDecoration(decoration!)).toMatchObject({
        artFrame: recipe.frame,
        background: 'solid',
        backgroundColor: recipe.color,
        shadow: recipe.shadow,
        padding: 19,
        radius: 0,
        borderWidth: 0,
        shadowX: 0,
      })
      expect(decoration?.tape).toBe(recipe.tape || undefined)
      if (recipe.shadow)
        expect(decoration).toMatchObject({ shadowBlur: 9, shadowY: 6, shadowOpacity: 28 })
    }
    expect(result.layers[0].decoration).not.toBe(result.layers[2].decoration)
    expect(get()).toMatchObject({ selectedIds: ['high', 'low'], selectedId: 'low', dirty: true })
    expect(draftProject()).toBe(result)
    expect(get().applyArtStyle({ ...recipe }, seed)).toBe(false)
    expect(publish).toHaveBeenCalledTimes(1)
    get().undo()
    expect(get().project).toBe(project)
    expect(project).toStrictEqual(before)
    expect(get()).toMatchObject({ canUndo: false, dirty: false, selectedIds: ['high', 'low'] })
    expect(draftProject()).toBeNull()
    get().redo()
    expect(get().project).toBe(result)
    expect(get().canRedo).toBe(false)
  })

  it('records frame-only and tape-only changes even when the geometry is identical', () => {
    const recipe = { ...torn, color: '#AABBCC' }
    expect(get().applyArtStyle(recipe, seed)).toBe(true)
    const first = get().project
    expect(first.layers[0].decoration?.backgroundColor).toBe('#aabbcc')
    const film = { ...recipe, frame: 'film' } as const
    expect(get().applyArtStyle(film, seed)).toBe(true)
    const second = get().project
    expect(get().applyArtStyle({ ...film, tape: false }, seed)).toBe(true)
    for (const i of [0, 2]) {
      expect(second.layers[i].decoration).toMatchObject({ artFrame: 'film', tape: true })
      expect(get().project.layers[i].decoration).not.toHaveProperty('tape')
    }
    get().undo()
    expect(get().project).toBe(second)
    get().undo()
    expect(get().project).toBe(first)
  })

  it('retains the applied look through rearrangement and ordinary edits until per-photo reset', () => {
    expect(get().applyArtStyle(torn, seed)).toBe(true)
    const styled = get().project
    expect(get().rearrangeArt({ mode: 'focus', tilt: 0, spread: 80, seed: 9 })).toBe(true)
    const moved = get().project
    for (const layer of moved.layers) {
      const old = styled.layers.find((l) => l.id === layer.id)!
      const { x, y, width, height, rotation } = layer
      expect(layer).toStrictEqual({ ...old, x, y, width, height, rotation })
    }
    get().undo()
    expect(get().project).toBe(styled)
    get().redo()
    expect(get().project).toBe(moved)
    get().select('low')
    get().setDecoration('low', { radius: 7 })
    const edited = get().project
    const low = edited.layers.find((l) => l.id === 'low')!
    expect(low.decoration).toMatchObject({ artFrame: 'torn', tape: true, radius: 7 })
    get().resetDecoration('low')
    expect(get().project.layers).toEqual(
      edited.layers.map((l) => (l === low ? { ...l, decoration: undefined } : l)),
    )
    get().undo()
    expect(get().project).toBe(edited)
  })

  function reject(recipe: ArtRecipe, error: RegExp, commandSeed = seed) {
    expect(get().patch('gap', { x: 11 })).toBe(true)
    const redo = get().project
    get().undo()
    const state = get()
    const draft = draftProject()
    const errors = vi.fn()
    const unsubscribe = onEditError(errors)
    try {
      expect(state.applyArtStyle(recipe, commandSeed)).toBe(false)
      expect(errors).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(error))
      expect(get()).toBe(state)
      expect(draftProject()).toBe(draft)
    } finally {
      unsubscribe()
    }
    get().redo()
    expect(get().project).toBe(redo)
    get().undo()
  }

  it('leaves selection, history and drafts intact on invalid style, seed or impossible fit', () => {
    expect(get().applyArtStyle(torn, seed)).toBe(true)
    reject({ ...torn, color: 'invalid' }, /风格参数/)
    reject(torn, /拼贴参数/, -1)
    load({ ...get().project, width: 1, height: 1 })
    reject(torn, /无法容纳/)
  })

  it('refuses just the added tape at the simulated 4 MiB limit without losing redo', () => {
    expect(get().applyArtStyle({ ...torn, tape: false }, seed)).toBe(true)
    const source = structuredClone(get().project)
    const bytes = () => measureManifest(captureProject(source)).size.manifestBytes
    source.layers[1].name += 'x'.repeat(MAX_MANIFEST_BYTES - bytes())
    expect(bytes()).toBe(MAX_MANIFEST_BYTES)
    load(source)
    reject(torn, /清单条目大小/)
  })
})
