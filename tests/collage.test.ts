import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { DEFAULT_TEXT } from '../src/text'
import { useEditor } from '../src/core/store'
import type { CollageOptions, Layer } from '../src/model'

const get = useEditor.getState
function picture(id: string, width: number, height: number): Layer {
  return {
    id,
    name: id,
    assetId: imageAssetId,
    x: 0,
    y: 0,
    width,
    height,
    visible: true,
    opacity: 1,
    rotation: 0,
  }
}
const first = picture('wide', 160, 80)
const second = picture('tall', 60, 120)
const caption = { ...picture('other', 100, 50), assetId: undefined, text: DEFAULT_TEXT }
const options: CollageOptions = {
  mode: 'horizontal',
  size: 80,
  gap: 10,
  margin: 5,
  fitBoard: true,
  unifyDecoration: false,
}

beforeEach(() => {
  get().reset()
  get().add([first, second, caption])
  get().selectMany([second.id, first.id])
})

it('updates selected pictures in stack order and resizes in one history entry', () => {
  const e = get()
  const original = e.project
  e.applyCollage(options)
  const placed = get().project
  expect([placed.width, placed.height]).toEqual([220, 90])
  expect(placed.layers[0]).toMatchObject({ x: 85, y: 45, width: 160, height: 80 })
  expect(placed.layers[1]).toMatchObject({ x: 195, y: 45, width: 40, height: 80 })
  expect(placed.layers[2]).toBe(caption)
  expect(get().selectedIds).toEqual([second.id, first.id])
  e.applyCollage(options)
  expect(get().project).toBe(placed)
  e.undo()
  expect(get().project).toBe(original)
  e.redo()
  expect(get().project).toBe(placed)
})

it('keeps canvas dimensions and rejects an invalid selection atomically', () => {
  const e = get()
  e.applyCollage({ ...options, fitBoard: false })
  const project = get().project
  expect([project.width, project.height]).toEqual([1920, 1080])
  expect(project.layers[0].x).toBe(85)
  e.selectMany([caption.id, first.id])
  expect(() => e.applyCollage(options)).toThrow()
  expect(get().project).toBe(project)
  e.undo()
  expect(get().project.layers[0]).toBe(first)
})

it('preserves selection and history after invalid bounds or fitting options', () => {
  const e = get()
  const original = e.project
  expect(() => e.applyCollage({ ...options, margin: -1 })).toThrow()
  expect(() => e.applyCollage({ ...options, gap: Number.NaN })).toThrow()
  expect(get().project).toBe(original)
  expect(get().selectedIds).toEqual([second.id, first.id])
})

it('reapplying a rotated layout does not create a history entry for floating-point residue', () => {
  const e = get()
  e.patch(first.id, { rotation: 13.7 })
  e.patch(second.id, { rotation: -37.5 })
  e.applyCollage(options)
  const placed = get().project
  e.applyCollage(options)
  expect(get().project).toBe(placed)
  e.undo()
  expect(get().project.layers[0].x).toBe(first.x)
  expect(get().project.layers[0].rotation).toBe(13.7)
})

it('contour commands keep other layers intact and undo the entire rearrangement once', () => {
  const e = get()
  const extra = Array.from({ length: 10 }, (_, i) => picture('photo' + i, 80, 80))
  e.add(extra)
  e.selectMany(extra.map((l) => l.id).reverse())
  const before = get().project
  const config = { ...options, mode: 'star' as const, fitBoard: false }
  e.applyCollage(config)
  const arranged = get().project
  expect(arranged.layers.slice(0, 3)).toEqual(before.layers.slice(0, 3))
  expect([arranged.width, arranged.height]).toEqual([before.width, before.height])
  expect(arranged.layers.slice(3).every((l, i) => l.id === extra[i].id)).toBe(true)
  e.applyCollage(config)
  expect(get().project).toBe(arranged)
  e.undo()
  expect(get().project).toBe(before)
  e.redo()
  expect(get().project).toBe(arranged)
  e.applyCollage({ ...config, size: 2048 })
  expect(get().project).not.toBe(arranged)
  e.undo()
  expect(get().project).toBe(arranged)
})
