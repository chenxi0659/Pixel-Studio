import { beforeEach, expect, it } from 'vitest'
import { imageAssetId } from './image-fixture'
import { useEditor } from '../src/core/store'
import type { Layer } from '../src/model'

const image: Layer = {
  id: 'photo',
  assetId: imageAssetId,
  name: 'photo',
  x: 10,
  y: 10,
  width: 20,
  height: 20,
  visible: true,
  opacity: 1,
  rotation: 0,
}
const get = useEditor.getState
const layer = () => get().project.layers[0]

beforeEach(() => {
  get().reset()
  get().add([image])
})

it('coalesces decoration previews and retains redo when a later gesture cancels', () => {
  const store = get()
  const before = get().project
  for (const radius of [5, 10, 15]) store.previewDecoration(image.id, { radius })
  expect(layer().decoration?.radius).toBe(15)
  store.finishDecoration()
  store.undo()
  expect(get().project).toBe(before)
  store.previewDecoration(image.id, { padding: 12 })
  store.finishDecoration(true)
  expect(get().project).toBe(before)
  store.redo()
  expect(layer().decoration?.radius).toBe(15)
})

it('keeps adjustment and decoration history independent across edits and copies', () => {
  const store = get()
  store.previewDecoration(image.id, {
    padding: 20,
    background: 'solid',
    backgroundColor: '#aaDD44',
  })
  store.setAdjustments(image.id, { brightness: 30 })
  store.duplicate(image.id)
  const copy = get().selectedId!
  store.setDecoration(copy, { padding: 50 })
  expect(layer().decoration?.padding).toBe(20)
  expect(layer().decoration?.backgroundColor).toBe('#aadd44')
  store.undo()
  store.undo()
  store.undo()
  expect(layer().adjustments).toBeUndefined()
  expect(layer().decoration?.padding).toBe(20)
  store.undo()
  expect(layer()).toBe(image)
})

it('commits decoration before crop or redaction and suspends changes in the active mode', () => {
  for (const mode of ['beginCrop', 'beginPrivacy'] as const) {
    const store = get()
    store.previewDecoration(image.id, { borderWidth: 120.8 })
    store[mode]()
    store.resetDecoration(image.id)
    expect(layer().decoration?.borderWidth).toBe(120)
    store.cancelCrop()
    store.endPrivacy()
    store.undo()
    expect(layer().decoration).toBeUndefined()
  }
})

it('clears all decorations on reset without clearing color adjustments', () => {
  const store = get()
  store.setAdjustments(image.id, { exposure: 90 })
  store.setDecoration(image.id, { radius: 100, shadow: true, shadowX: 200, shadowBlur: 0 })
  expect(layer().decoration).toMatchObject({
    radius: 100,
    shadow: true,
    shadowX: 120,
    shadowBlur: 0,
  })
  store.resetDecoration(image.id)
  expect(layer().decoration).toBeUndefined()
  expect(layer().adjustments?.exposure).toBe(90)
  store.undo()
  expect(layer().decoration?.radius).toBe(100)
})
