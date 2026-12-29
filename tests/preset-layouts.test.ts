import { expect, it } from 'vitest'
import { createPresetDraft } from '../src/core/preset'
import { presetLayouts } from '../src/core/presetLayouts'
import type { Crop, PresetSlot } from '../src/model'

// Extend every rectangle to the right and bottom by one gap. Disjoint rectangles
// of the full extended area leave neither extra gutters nor an outer margin.
function geometry(slots: PresetSlot[], width: number, height: number, gap: number, label: string) {
  const ids = new Set<string>()
  const frames: string[] = []
  let area = 0
  for (const [i, { id, frame }] of slots.entries()) {
    const { left, top, right, bottom } = frame
    const edges = [left, top, right, bottom]
    if (!id.trim() || ids.has(id)) expect.fail(`${label}: invalid slot ID ${id}`)
    ids.add(id)
    if (
      !edges.every(Number.isInteger) ||
      left < 0 ||
      top < 0 ||
      right > width ||
      bottom > height ||
      left >= right ||
      top >= bottom
    )
      expect.fail(`${label}: invalid slot ${id} (${edges})`)
    for (let j = 0; j < i; j++) {
      const other = slots[j].frame
      if (
        left < other.right + gap &&
        right + gap > other.left &&
        top < other.bottom + gap &&
        bottom + gap > other.top
      )
        expect.fail(`${label}: insufficient gap between ${id} and ${slots[j].id}`)
    }
    area += (right - left + gap) * (bottom - top + gap)
    frames.push(edges.join(','))
  }
  expect(area, label).toBe((width + gap) * (height + gap))
  return frames.sort().join(';') // Slot IDs and assignment order do not change the layout.
}

function checkLayouts(count: number, width: number, height: number, gap: number) {
  const layouts = presetLayouts(count, width, height, gap)
  const label = `${count} pictures, ${width}×${height}, gap ${gap}`
  expect(layouts.length, label).toBeGreaterThan(0)
  expect(new Set(layouts.map((l) => l.id)).size, label).toBe(layouts.length)
  const unique = new Set<string>()
  for (const { id, name, slots } of layouts) {
    if (!id.trim() || !name.trim()) expect.fail(`${label}: missing layout ID or name`)
    expect(slots, `${label}: ${id}`).toHaveLength(count)
    const key = geometry(slots, width, height, gap, `${label}: ${id}`)
    expect(unique.has(key), `${label}: duplicate geometry at ${id}`).toBe(false)
    unique.add(key)
  }
  return layouts.length
}

it.each([
  [1920, 1080, 0],
  [1081, 1921, 13],
  [1201, 1201, 1],
])('tiles %i×%i with gap %i for every supported count', (width, height, gap) => {
  for (let count = 2; count <= 100; count++) {
    const n = checkLayouts(count, width, height, gap)
    if (count <= 10) expect(n, `${count} pictures`).toBe(10)
    else expect(n, `${count} pictures`).toBeGreaterThan(1)
  }
})

it.each([2, 10, 11, 100])('keeps IDs, names, order and coordinates stable for %i pictures', (n) => {
  const first = structuredClone(presetLayouts(n, 997, 613, 7))
  expect(presetLayouts(n, 997, 613)).toStrictEqual(presetLayouts(n, 997, 613, 0))
  expect(presetLayouts(n, 997, 613, 7)).toStrictEqual(first)
})

it('deduplicates rounded layouts even when only one arrangement fits', () => {
  expect(checkLayouts(2, 2, 2, 0)).toBeLessThanOrEqual(2)
  expect(checkLayouts(2, 2, 1, 0)).toBe(1)
  expect(checkLayouts(10, 1, 4618, 512)).toBe(1)
  expect(checkLayouts(11, 5131, 1, 512)).toBe(1)
  expect(checkLayouts(100, 46, 46, 4)).toBe(1)
})

it.each([6, 36])(
  'keeps all frames independent across candidates and calls for %i pictures',
  (n) => {
    const layouts = presetLayouts(n, 1280, 720, 8)
    const slots = [...layouts, ...presetLayouts(n, 1280, 720, 8)].flatMap((l) => l.slots)
    expect(new Set(slots).size).toBe(slots.length)
    expect(new Set(slots.map((s) => s.frame)).size).toBe(slots.length)
  },
)

it('fits narrow boards, partial grids and the maximum pixel budget', () => {
  checkLayouts(10, 8192, 1, 512)
  checkLayouts(100, 1, 8192, 78)
  checkLayouts(11, 4, 3, 0)
  checkLayouts(100, 8192, 4096, 512)
})

it('rejects invalid arguments and insufficient capacity with a Chinese error', () => {
  const invalid = (n: number, w: number, h: number, gap = 0) => {
    expect(() => presetLayouts(n, w, h, gap), `${n}, ${w}, ${h}, ${gap}`).toThrow(
      expect.objectContaining({ name: 'Error', message: expect.stringMatching(/\p{Script=Han}/u) }),
    )
  }
  for (const n of [1, 101, 2.5, NaN, Infinity]) invalid(n, 1920, 1080)
  for (const gap of [-1, 513, 1.5, NaN, Infinity]) invalid(2, 1920, 1080, gap)
  for (const side of [0, 8193, 1.5, NaN, Infinity]) {
    invalid(2, side, 1080)
    invalid(2, 1080, side)
  }
  invalid(2, 8192, 4097)
  invalid(2, 1, 1)
  invalid(2, 513, 513, 512)
  invalid(11, 5130, 1, 512)
  invalid(100, 46, 45, 4)
})

function croppedPictures(count: number, width: number, crop: Crop) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    name: '照片',
    assetId: 'a'.repeat(64),
    visible: true,
    opacity: 1,
    x: 0,
    y: 0,
    width,
    height: 1,
    rotation: 0,
    crop,
  }))
}

it.each([
  { side: 'top', gap: 152 },
  { side: 'top', gap: 160 },
  { side: 'left', gap: 152 },
  { side: 'left', gap: 160 },
])('keeps a full $side cover for 22 pictures with gap $gap', ({ side, gap }) => {
  const top = side === 'top'
  const width = top ? 1024 : 768
  const height = top ? 768 : 1024
  const id = `preset-22-${side}`
  const layout = presetLayouts(22, width, height, gap).find((l) => l.id === id)
  if (!layout) expect.fail(`Missing ${id} at gap ${gap}`)
  const { slots } = layout
  expect(slots).toHaveLength(22)
  geometry(slots, width, height, gap, id)
  // The remaining 21 pictures fit in a 7×3 grid (transposed for a left cover).
  const span = Math.round(((768 - gap) * 2) / 5)
  const frame = { left: 0, top: 0, right: top ? width : span, bottom: top ? span : height }
  expect(slots[0].frame).toEqual(frame)
  const layers = croppedPictures(22, 1, { x: 0, y: 0, width: 1, height: 1 })
  const { windows } = createPresetDraft(layers, slots)
  expect(windows[0]).toMatchObject({ frame, image: { id: layers[0].id } })
})

it('prioritizes balanced frames for 78 pictures with a wide gap', () => {
  const [first] = presetLayouts(78, 1080, 1920, 152)
  const sizes = first.slots.map(({ frame: f }) => [f.right - f.left, f.bottom - f.top])
  expect.soft(Math.min(...sizes.flat())).toBeGreaterThanOrEqual(20)
  const ratios = sizes.map(([w, h]) => Math.max(w / h, h / w))
  expect.soft(Math.max(...ratios)).toBeLessThanOrEqual(2)
})

it('rejects only the five splits that exceed the source size limit with an extreme crop', () => {
  const layers = croppedPictures(2, 2048, { x: 0, y: 0, width: 1 / 512, height: 1 })
  const layouts = presetLayouts(2, 1920, 1080, 0)
  const fullHeight = layouts.filter(({ slots }) =>
    slots.every(({ frame }) => frame.bottom - frame.top === 1080),
  )
  const fullWidth = layouts.filter(({ slots }) =>
    slots.every(({ frame }) => frame.right - frame.left === 1920),
  )
  expect(fullHeight).toHaveLength(5)
  expect(fullWidth).toHaveLength(5)
  for (const { id, slots } of fullHeight) {
    expect(() => createPresetDraft(layers, slots), id).toThrow(/超出预设范围/)
  }
  for (const { id, slots } of fullWidth) {
    expect(createPresetDraft(layers, slots).windows, id).toHaveLength(2)
  }
})

it.each([2, 10, 11, 100])('assembles %i cropped pictures directly into each layout', (count) => {
  const crop = { x: 0.25, y: 0, width: 0.75, height: 1 }
  const layers = croppedPictures(count, 900, crop)
  const layouts = presetLayouts(count, 797, 601, 7)
  for (const { slots } of layouts) {
    const { windows, backgroundFrame } = createPresetDraft(layers, slots)
    expect(backgroundFrame).toEqual({ left: 0, top: 0, right: 797, bottom: 601 })
    expect(windows.map(({ id, frame }) => ({ id, frame }))).toEqual(slots)
    expect(windows.map((w) => w.image.id)).toEqual(layers.map((l) => l.id))
    // A covering picture may extend past the board; the UV crop must stay inside its source.
    expect(windows.some(({ image }) => image.x - image.width / 2 < 0)).toBe(true)
  }
  const bad = { ...layers[0], crop: { ...crop, x: 0.26 } }
  expect(() => createPresetDraft([bad, ...layers.slice(1)], layouts[0].slots)).toThrow(/裁剪/)
})
