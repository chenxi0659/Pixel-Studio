import { expect, it } from 'vitest'
import type { ArtLayoutOptions, Layer } from '../model'
import { artLayout } from './artLayout'
import { visibleBounds } from './bounds'

const board = { width: 800, height: 800 }
const options: ArtLayoutOptions = { mode: 'stack', tilt: 15, spread: 60, seed: 42 }
const pictures = (count: number) =>
  Array.from({ length: count }, (_, i): Layer => ({
    id: `picture-${i}`,
    name: `Photo ${i}`,
    assetId: i.toString(16).padStart(64, '0'),
    x: -50,
    y: 200,
    width: 100,
    height: 100,
    rotation: 90,
    opacity: 1,
    visible: true,
  }))

function checked(input: Layer[], size: typeof board, settings: ArtLayoutOptions) {
  const before = structuredClone({ input, size, settings })
  const result = artLayout(input, size, settings)
  expect({ input, size, settings }).toStrictEqual(before)
  const sources = new Map(input.map((layer) => [layer.id, layer]))
  expect(result.map((l) => l.id).sort()).toEqual([...sources.keys()].sort())
  for (const layer of result) {
    const { id, x, y, width, height, rotation } = layer
    const source = sources.get(id)!
    expect(layer).toStrictEqual({ ...source, x, y, width, height, rotation })
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(0.001)
    expect(width / height).toBeCloseTo(source.width / source.height, 9)
    expect(Math.abs(rotation)).toBeLessThanOrEqual(settings.tilt)
    const b = visibleBounds(layer)
    expect(x + b.left).toBeGreaterThanOrEqual(-1e-8)
    expect(y + b.top).toBeGreaterThanOrEqual(-1e-8)
    expect(x + b.left + b.width).toBeLessThanOrEqual(size.width + 1e-8)
    expect(y + b.top + b.height).toBeLessThanOrEqual(size.height + 1e-8)
  }
  return result
}

it.each(['stack', 'focus'] as const)(
  '%s reproduces by ID and varies with seed and spread',
  (mode) => {
    const input = pictures(8)
    const settings = { ...options, mode }
    const first = checked(input, board, settings)
    expect(artLayout([...input].reverse(), board, settings)).toStrictEqual(first)
    expect(first.some((l) => l.rotation !== 0)).toBe(true)
    const next = artLayout(input, board, { ...settings, seed: 1234 })
    expect(next.map((l) => l.id)).not.toEqual(first.map((l) => l.id))
    const centers = (layers: Layer[]) => layers.map(({ x, y }) => [x, y])
    expect(centers(artLayout(input, board, { ...settings, spread: 0 }))).not.toEqual(centers(first))
  },
)

it('stacks overlapping squares and gives focus a single larger picture', () => {
  const input = pictures(6)
  const stack = checked(input, board, options)
  // Overlapping inscribed circles guarantee the rotated squares really overlap.
  const overlaps = stack.some((a, i) =>
    stack.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.45 * (a.width + b.width)),
  )
  expect(overlaps).toBe(true)
  const focus = checked(input, board, { ...options, mode: 'focus' })
  const areas = focus.map((l) => l.width * l.height).sort((a, b) => b - a)
  expect(areas[0]).toBeGreaterThan(areas[1])
  expect(focus).not.toEqual(stack)
})

it.each(['stack', 'focus'] as const)(
  '%s fits the minimum board and 100 decorated images',
  (mode) => {
    checked(pictures(2), { width: 1, height: 1 }, { mode, seed: 0, tilt: 0, spread: 0 })
    const input = pictures(100).map((l, i): Layer => ({
      ...l,
      width: [20, 100, 500][i % 3],
      flipX: true,
      opacity: 0.7,
      mask: 'ellipse',
      crop: { x: 0.2, y: 0, width: 0.5, height: 1 },
      adjustments: { exposure: i },
      decoration: {
        radius: 12,
        padding: 23,
        shadow: true,
        shadowX: -78,
        shadowY: 54,
        shadowBlur: 9,
      },
    }))
    input[0].redactions = [
      {
        id: 'cover',
        kind: 'rect',
        rect: input[0].crop!,
        effect: 'solid',
        color: '#112233',
        strength: 16,
        brushSize: 40,
        layerState: { locked: true },
      },
    ]
    for (const size of [board, { width: 8192, height: 4096 }, { width: 640, height: 1024 }]) {
      checked(input, size, { mode, seed: 0xffffffff, tilt: 45, spread: 100 })
    }
  },
)

it.each([0, 1, 101])('rejects a selection of %i images', (count) => {
  expect(() => artLayout(pictures(count), board, options)).toThrow(/\S/)
})

it.each([
  { locked: true },
  { visible: false },
  { groupId: 'group' },
  { assetId: undefined, marker: { number: 1, color: '#ffffff' } },
  { id: 'picture-0' },
  { width: 0 },
  { height: NaN },
  { width: 10000, height: 0.001 },
  { decoration: { padding: 512, borderWidth: 1 } },
])('rejects the whole selection for an invalid or unplaceable image: %j', (change) => {
  const input = pictures(3)
  input[2] = { ...input[2], ...change }
  const before = structuredClone(input)
  expect(() => artLayout(input, board, options)).toThrow(/\S/)
  expect(input).toStrictEqual(before)
})

it.each([
  [0, 800],
  [800, 1.5],
  [8193, 100],
  [8192, 4097],
])('rejects invalid board dimensions %s × %s', (width, height) => {
  expect(() => artLayout(pictures(2), { width, height }, options)).toThrow(/\S/)
})

it.each([
  { mode: 'grid' as ArtLayoutOptions['mode'] },
  { tilt: -1 },
  { tilt: 1.5 },
  { tilt: 46 },
  { spread: -1 },
  { spread: 99.5 },
  { spread: 101 },
  { seed: -1 },
  { seed: 0.5 },
  { seed: 2 ** 32 },
])('rejects invalid options: %j', (change) => {
  expect(() => artLayout(pictures(2), board, { ...options, ...change })).toThrow(/\S/)
})
