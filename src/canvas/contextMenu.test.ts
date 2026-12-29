import { FabricObject, Point } from 'fabric'
import { afterEach, expect, it, vi } from 'vitest'
import { canvasContextTargets, trackContextPointers } from '../core/layerContext'
import { redactionLayers } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer } from '../model'
import { attachCanvasContext, contextTarget } from './contextMenu'

const photo: Layer = {
  id: 'photo',
  assetId: 'asset',
  name: 'image',
  x: 0,
  y: 0,
  width: 100,
  height: 40,
  rotation: 90,
  visible: true,
  opacity: 1,
}
const centre = new Point(0, 0)
function picture(layer: Layer) {
  return new FabricObject({
    left: layer.x,
    top: layer.y,
    angle: layer.rotation,
    width: layer.width,
    height: layer.height,
    selectable: !layer.locked,
  })
}

it('hits actual rotated members in stack order, excluding selection gaps and blocked layers', () => {
  const a = { ...photo, groupId: 'g' }
  const b = { ...photo, id: 'other', x: 100, groupId: 'g' }
  const above = { ...photo, id: 'above', locked: true }
  const layers = [a, above, b]
  const pictures = new Map(layers.map((layer) => [layer.id, picture(layer)]))
  const hit = (x: number, y: number) =>
    contextTarget(layers, [a.id, b.id], new Point(x, y), pictures, () => undefined)
  expect(hit(100, 40)).toBe(b.id)
  expect(hit(40, 0)).toBeUndefined()
  expect(hit(0, 0)).toBeUndefined()
  above.visible = false
  expect(hit(0, 0)).toBe(a.id)
  pictures.get(a.id)!.selectable = false // Another group member is locked or hidden.
  expect(hit(0, 0)).toBeUndefined()
})

it('keeps selected batches and groups together, allowing child hits during inline editing', () => {
  const source: Layer = {
    ...photo,
    redactions: [
      {
        id: 'r',
        kind: 'rect',
        effect: 'solid',
        color: '#111111',
        strength: 16,
        brushSize: 2,
        rect: { x: 0, y: 0, width: 1, height: 1 },
      },
    ],
  }
  const other: Layer = { ...photo, id: 'other', x: 100 }
  const layers = [source, other]
  const pictures = new Map(layers.map((layer) => [layer.id, picture(layer)]))
  const [child] = redactionLayers(source)
  const pick = vi.fn(() => child)
  const hit = (...ids: string[]) => contextTarget(layers, ids, centre, pictures, pick)
  expect(hit(source.id, other.id)).toBe(source.id)
  expect(hit()).toBe(child.id)
  expect(hit(source.id)).toBe(child.id)
  source.groupId = other.groupId = 'g'
  expect(hit()).toBe(source.id)
  expect(hit(source.id, other.id)).toBe(source.id)
  expect(hit(source.id)).toBe(child.id)
  expect(hit(child.id)).toBe(child.id)
  expect(pick).toHaveBeenLastCalledWith(source, centre, child)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('tracks simultaneous drags across surfaces until release, cancellation or blur', () => {
  vi.stubGlobal('window', new EventTarget())
  const pointers = new Set<number>()
  const detach = trackContextPointers(pointers)
  function send(type: string, pointerId: number, button = 0) {
    window.dispatchEvent(Object.assign(new Event(type), { pointerId, button }))
  }
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    send('pointerdown', 7)
    send('pointerdown', 8)
    send('pointerdown', 9, 2)
    expect([...pointers]).toEqual([7, 8])
    send('pointerup', 7)
    expect([...pointers]).toEqual([8])
    send(end, 8)
    expect(pointers.size).toBe(0)
  }
  detach()
  send('pointerdown', 1)
  expect(pointers.size).toBe(0)
})

it('publishes a hit only on contextmenu, after blur, with no selection or gesture side effects', () => {
  const initial = useEditor.getState()
  const state = { ...initial, project: { ...initial.project, layers: [photo] }, select: vi.fn() }
  vi.spyOn(useEditor, 'getState').mockReturnValue(state)
  const object = picture(photo)
  object.selectable = false
  class Field {
    matches = () => true
    blur = vi.fn(() => {
      object.selectable = true
    })
  }
  const field = new Field()
  vi.stubGlobal('HTMLElement', Field)
  vi.stubGlobal('document', { activeElement: field, querySelector: () => null })
  vi.stubGlobal('window', new EventTarget())
  const el = new EventTarget() as HTMLCanvasElement
  el.closest = () => null
  const canvas = { upperCanvasEl: el, getScenePoint: () => centre }
  const busy = vi.fn(() => false)
  const detach = attachCanvasContext(canvas, new Map([[photo.id, object]]), busy, () => undefined)
  const tool = vi.fn()
  el.addEventListener('pointerdown', tool)
  const request = (buttons = 2) => {
    const e = Object.assign(new Event('contextmenu', { cancelable: true }), { buttons })
    el.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(e.cancelBubble).toBe(false)
    return canvasContextTargets.get(e)
  }
  el.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 2, pointerId: 1 }))
  expect(tool).not.toHaveBeenCalled()
  el.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0, pointerId: 7 }))
  expect(tool).toHaveBeenCalledOnce()
  expect(request(3)).toBeUndefined()
  busy.mockReturnValueOnce(true)
  expect(request()).toBeUndefined()
  state.tool = 'text'
  expect(request()).toBeUndefined()
  state.tool = 'select'
  state.redactionGesture = true
  expect(request()).toBeUndefined()
  state.redactionGesture = false
  expect(field.blur).not.toHaveBeenCalled()
  expect(request(0)).toBe(photo.id)
  expect(state.select).not.toHaveBeenCalled()
  canvas.getScenePoint = () => new Point(100, 100)
  expect(request()).toBeUndefined()
  detach()
  expect(el.dispatchEvent(new Event('contextmenu', { cancelable: true }))).toBe(true)
})
