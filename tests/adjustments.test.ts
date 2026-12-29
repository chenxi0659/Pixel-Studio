import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { DEFAULT_TEXT } from '../src/text'
import { useEditor } from '../src/core/store'
import { normalizeAdjustments, neutral } from '../src/adjustments'
import type { Layer } from '../src/model'
const state = useEditor.getState
const image: Layer = {
  id: 'a',
  assetId: imageAssetId,
  name: 'a',
  x: 1,
  y: 1,
  width: 20,
  height: 30,
  visible: true,
  opacity: 1,
  rotation: 0,
}
beforeEach(() => {
  state().reset()
  state().add([image])
})
const first = () => state().project.layers[0]

it('normalizes partial values without modifying the source', () => {
  expect(normalizeAdjustments({ brightness: 25.6, contrast: 150, saturation: -180 })).toEqual({
    ...neutral,
    brightness: 26,
    contrast: 100,
    saturation: -100,
  })
  state().setAdjustments('a', { contrast: Infinity })
  expect(first()).toBe(image)
})

it('coalesces a drag, allows reset in one step and keeps redo after cancelling', () => {
  const e = state()
  for (let i = 1; i <= 70; i++) e.previewAdjustments('a', { brightness: i })
  expect(first().adjustments?.brightness).toBe(70)
  e.finishAdjustments()
  e.undo()
  expect(first()).toBe(image)
  e.previewAdjustments('a', { brightness: 28 })
  e.finishAdjustments(true)
  expect(first()).toBe(image)
  expect(state().canRedo).toBe(true)
  e.redo()
  e.setAdjustments('a', { contrast: 30, saturation: -45 })
  e.resetAdjustments('a')
  expect(first().adjustments).toBeUndefined()
  e.undo()
  expect(first().adjustments).toEqual({ ...neutral, brightness: 70, contrast: 30, saturation: -45 })
  expect(image.adjustments).toBeUndefined()
})

it('restores the original project reference when the drag returns to neutral', () => {
  const prev = state().project
  state().previewAdjustments('a', { contrast: -40 })
  state().previewAdjustments('a', neutral)
  state().finishAdjustments()
  expect(state().project).toBe(prev)
  state().undo()
  expect(state().project.layers).toHaveLength(0)
})

it('settles preview before a competing command and keeps the copy independent', () => {
  const e = state()
  e.previewAdjustments('a', { contrast: 50 })
  e.duplicate('a')
  e.setAdjustments(state().selectedId!, { contrast: 10 })
  expect(first().adjustments?.contrast).toBe(50)
  expect(state().project.layers[1].adjustments?.contrast).toBe(10)
  e.undo()
  e.undo()
  expect(first().adjustments?.contrast).toBe(50)
  e.undo()
  expect(first()).toBe(image)
})

it('excludes locked, hidden, unselected and non-image layers', () => {
  const e = state()
  for (const flags of [
    { locked: true },
    { visible: false },
    { assetId: undefined, text: DEFAULT_TEXT },
  ]) {
    const target = { ...image, ...flags, id: crypto.randomUUID() }
    e.add([target])
    e.setAdjustments(target.id, { brightness: 50 })
    expect(state().project.layers.at(-1)).toBe(target)
  }
  e.setAdjustments('a', { brightness: 50 })
  expect(first()).toBe(image)
})

it.each(['beginPrivacy', 'beginCrop'] as const)(
  'settles a drag before %s and rejects conflicting changes',
  (cmd) => {
    const e = state()
    e.previewAdjustments('a', { saturation: -100 })
    e[cmd]()
    e.resetAdjustments('a')
    expect(first().adjustments?.saturation).toBe(-100)
    e.endPrivacy()
    e.cancelCrop()
    e.undo()
    expect(first()).toBe(image)
  },
)

it('keeps color settings through monochrome and restores all values after undoing reset', () => {
  const e = state()
  e.setAdjustments('a', { exposure: 250, temperature: -34.7, saturation: 20 })
  const color = first().adjustments
  expect(color).toEqual({ ...neutral, exposure: 200, temperature: -35, saturation: 20 })
  e.setAdjustments('a', { monochrome: true })
  expect(first().adjustments).toEqual({ ...color, monochrome: true })
  e.setAdjustments('a', { monochrome: false })
  expect(first().adjustments).toEqual(color)
  e.undo()
  e.resetAdjustments('a')
  expect(first().adjustments).toBeUndefined()
  e.undo()
  expect(first().adjustments).toEqual({ ...color, monochrome: true })
})

it('treats missing adjustment fields as neutral during preview and reset', () => {
  const e = state()
  const legacy = { ...image, id: 'legacy', adjustments: { brightness: 25 } }
  e.add([legacy])
  e.setAdjustments(legacy.id, { monochrome: false, temperature: 0 })
  expect(state().project.layers.at(-1)).toBe(legacy)
  e.previewAdjustments(legacy.id, { temperature: 36, exposure: -24 })
  e.finishAdjustments(true)
  expect(state().project.layers.at(-1)).toBe(legacy)
})

it('bounds whole-image details and resets them in the same history as color', () => {
  const e = state()
  e.setAdjustments('a', { sharpness: -5, blur: -2 })
  expect(first()).toBe(image)
  e.setAdjustments('a', { sharpness: 150, blur: 25, monochrome: true })
  expect(first().adjustments).toEqual({ ...neutral, sharpness: 100, blur: 20, monochrome: true })
  e.previewAdjustments('a', { blur: 8 })
  e.finishAdjustments(true)
  expect(first().adjustments?.blur).toBe(20)
  e.resetAdjustments('a')
  expect(first().adjustments).toBeUndefined()
  e.undo()
  expect(first().adjustments?.sharpness).toBe(100)
  expect(first().adjustments?.blur).toBe(20)
})
