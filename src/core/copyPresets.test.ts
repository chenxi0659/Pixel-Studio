import { afterEach, expect, it, vi } from 'vitest'
import type { Layer, PresetMask, PresetWindow, Redaction } from '../model'
import { validateProject } from '../project/schema'
import { copyLayers } from './copyLayers'
import { createPresetDraft, fitPresetBackground, presetGeometry } from './preset'
import { MAX_COORDINATE } from './size'

function picture(redactions?: Redaction[]): PresetWindow['image'] {
  return {
    id: crypto.randomUUID(),
    name: '照片',
    assetId: 'a'.repeat(64),
    x: 4,
    y: 4,
    width: 8,
    height: 8,
    rotation: 0,
    opacity: 1,
    visible: true,
    redactions,
  }
}

function mask(): PresetMask {
  const shared: Redaction[] = [
    {
      id: crypto.randomUUID(),
      kind: 'brush',
      points: [{ x: 0.25, y: 0.75 }],
      effect: 'solid',
      color: '#112233',
      strength: 16,
      brushSize: 40,
      layerState: { hidden: true, locked: true },
    },
  ]
  return {
    x: 0.125,
    y: -0.5,
    scale: 0.1,
    backgroundFrame: { left: 0, top: 0, right: 15, bottom: 20 },
    background: { kind: 'image', image: { ...picture(shared), assetId: 'b'.repeat(64) } },
    windows: [
      {
        id: crypto.randomUUID(),
        frame: { left: 0, top: 0, right: 8, bottom: 8 },
        image: picture(shared),
      },
      {
        id: crypto.randomUUID(),
        frame: { left: 10, top: 0, right: 18, bottom: 8 },
        image: { ...picture(shared), x: 14 },
      },
    ],
  }
}

function parent(preset: PresetMask): Layer {
  return {
    id: crypto.randomUUID(),
    name: '拼图',
    visible: true,
    opacity: 0.7,
    preset,
    ...presetGeometry(preset),
  }
}

function pictures({ background, windows }: PresetMask) {
  if (background.kind !== 'image') throw Error('缺少图片背景')
  return [background.image, ...windows.map((w) => w.image)]
}

function ids(layer: Layer) {
  const preset = layer.preset!
  return [
    layer.id,
    ...preset.windows.map((w) => w.id),
    ...pictures(preset).flatMap((image) => [image.id, image.redactions![0].id]),
  ]
}

afterEach(() => {
  vi.restoreAllMocks()
})

it.each(['duplicate', 'paste'] as const)(
  '%s moves the parent only and isolates shared regions in every window and the background',
  (mode) => {
    const original = mask()
    const source = { ...parent(original), locked: mode === 'paste' }
    const before = structuredClone(source)
    const [copy] = copyLayers([source], [source], mode)
    const preset = copy.preset!
    const moved = { ...original, x: original.x + 24, y: original.y + 24 }
    expect(copy).toMatchObject({
      ...presetGeometry(moved),
      name: mode === 'paste' ? '拼图' : '拼图 副本',
      locked: source.locked,
      opacity: source.opacity,
    })
    expect(preset).toMatchObject({ x: moved.x, y: moved.y, scale: original.scale })
    expect(preset.backgroundFrame).toEqual(original.backgroundFrame)
    expect(preset.backgroundFrame).not.toBe(original.backgroundFrame)
    expect(preset.windows.map((w) => w.frame)).toEqual(original.windows.map((w) => w.frame))
    const images = pictures(preset)
    const owners = pictures(original)
    expect(new Set(ids(copy)).size).toBe(9)
    const occupied = new Set(ids(source))
    expect(ids(copy).some((id) => occupied.has(id))).toBe(false)
    expect(new Set(images.map((image) => image.redactions)).size).toBe(3)
    for (const [i, image] of images.entries()) {
      expect(image).toEqual({
        ...owners[i],
        id: expect.any(String),
        redactions: [{ ...owners[i].redactions![0], id: expect.any(String) }],
      })
    }
    delete images[0].redactions![0].layerState!.hidden
    expect(images[1].redactions![0].layerState?.hidden).toBe(true)
    expect(source).toEqual(before)
  },
)

it.each(['source', 'destination'])(
  'reserves every %s object ID before assigning the first pasted ID',
  (side) => {
    const source = parent(mask())
    const target = parent(mask())
    const existing = side === 'source' ? source : target
    for (const image of pictures(existing.preset!)) {
      image.redactions = [{ ...image.redactions![0], id: crypto.randomUUID() }]
    }
    const occupied = new Set(ids(existing))
    const generate = vi.spyOn(crypto, 'randomUUID')
    for (const id of occupied)
      generate.mockReturnValueOnce(id as ReturnType<typeof crypto.randomUUID>)
    const [copy] = copyLayers([source], [target], 'paste')
    expect(ids(copy).some((id) => occupied.has(id))).toBe(false)
  },
)

it.each([
  { x: MAX_COORDINATE - 180, y: 0, dx: 0, dy: 24 },
  { x: 0, y: MAX_COORDINATE - 200, dx: 24, dy: 0 },
  { x: MAX_COORDINATE - 204, y: MAX_COORDINATE - 224, dx: 24, dy: 24 },
])('limits the entire batch by projected window and background edges at ($x, $y)', (point) => {
  const { x, y, dx, dy } = point
  const source = parent({ ...mask(), x, y, scale: 10, background: { kind: 'transparent' } })
  const plain = picture()
  const [other, copy] = copyLayers([plain, source], [], 'duplicate')
  expect(other).toMatchObject({ x: plain.x + dx, y: plain.y + dy })
  expect(copy.preset).toMatchObject({ x: x + dx, y: y + dy, background: { kind: 'transparent' } })
  expect(copy).toMatchObject(presetGeometry(copy.preset!))
})

it('applies the coordinate limit of an ordinary layer to a preset in the same batch', () => {
  const background = { kind: 'solid', color: '#112233' } as const
  const preset = { ...mask(), background }
  const [copy] = copyLayers([parent(preset), { ...picture(), y: MAX_COORDINATE }], [], 'paste')
  expect(copy.preset).toMatchObject({ x: preset.x + 24, y: preset.y, background })
  expect(copy.preset!.background).not.toBe(background)
  expect(copy).toMatchObject(presetGeometry(copy.preset!))
})

it.each(['duplicate', 'paste'] as const)(
  '%s shifts the batch vertically when only the restored background would overflow on X',
  (mode) => {
    const slots = [0, 100].map((left, i) => ({
      id: `slot${i}`,
      frame: { left, top: 0, right: left + 100, bottom: 100 },
    }))
    const image = {
      ...picture(),
      width: 100,
      height: 100,
      crop: { x: 0, y: 0, width: 0.25, height: 1 },
    }
    const preset: PresetMask = {
      ...createPresetDraft([picture(), picture()], slots),
      x: MAX_COORDINATE - 410,
      background: { kind: 'image', image },
    }
    const shifted = { ...preset, x: preset.x + 24, y: preset.y + 24 }
    expect(() => presetGeometry(shifted)).not.toThrow()
    expect(() => fitPresetBackground(shifted, image)).toThrow(/超出预设范围/)
    const plain = picture()
    const project = validateProject({
      version: 3,
      width: 200,
      height: 100,
      layers: [parent(preset), plain],
    })
    const [copy, other] = copyLayers(project.layers, [], mode)
    expect(copy.preset).toMatchObject({ x: preset.x, y: preset.y + 24 })
    expect(other).toMatchObject({ x: plain.x, y: plain.y + 24 })
    expect(validateProject({ ...project, layers: [copy, other] }).version).toBe(3)
  },
)

it.each(['precision', 'separation'])(
  'keeps all copies in place if shifting breaks %s',
  (reason) => {
    const preset = { ...mask(), x: 0, y: 0, scale: reason === 'precision' ? 1e-9 : 1 }
    if (reason === 'separation') {
      preset.windows[0].image.x = MAX_COORDINATE
      preset.windows[0].image.y = MAX_COORDINATE
    }
    const plain = picture()
    const [copy, other] = copyLayers([parent(preset), plain], [], 'paste')
    expect(copy.preset).toMatchObject({ x: 0, y: 0 })
    expect(copy).toMatchObject(presetGeometry(preset))
    expect(other).toMatchObject({ x: plain.x, y: plain.y })
  },
)
