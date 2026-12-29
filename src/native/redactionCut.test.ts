import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { imageAssetId } from '../../tests/image-fixture'
import { redactionKey } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer, Redaction } from '../model'
import { attachClipboard, clipboardAssetIds } from './clipboard'

const get = useEditor.getState
const childA = redactionKey('a', 'r')
const childB = redactionKey('b', 'r')
const region: Redaction = {
  id: 'r',
  kind: 'rect',
  rect: { x: 0.2, y: 0.1, width: 0.5, height: 0.4 },
  effect: 'solid',
  color: '#112233',
  strength: 16,
  brushSize: 40,
}
const a: Layer = {
  id: 'a',
  name: '图片',
  assetId: imageAssetId,
  groupId: 'group',
  x: 50,
  y: 50,
  width: 100,
  height: 100,
  rotation: 0,
  visible: true,
  opacity: 1,
  redactions: [region],
}
const b: Layer = { ...a, id: 'b', redactions: [{ ...region, color: '#445566' }] }
const fields = new Map<string, string>()
const notify = vi.fn()
let detach: () => void

function send(type: 'cut' | 'copy' | 'paste', handled = true) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, {
    clipboardData: {
      files: [],
      setData: fields.set.bind(fields),
      getData: (key: string) => fields.get(key) ?? '',
      clearData: fields.delete.bind(fields),
    },
  })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(handled)
}

beforeEach(() => {
  fields.clear()
  notify.mockClear()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  detach = attachClipboard(vi.fn(), () => false, notify)
  get().loadProject({ ...get().project, layers: [a, b] })
  get().select(childA)
})

afterEach(() => {
  detach()
  get().reset()
  vi.unstubAllGlobals()
})

function expectGroupPasteRefused() {
  const before = get()
  expect(before.selectedIds).toEqual(['b', 'a'])
  send('paste')
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('单选'))
  expect(get()).toBe(before)
}

it('pastes a cut child back to its grouped source once and undoes paste and cut separately', () => {
  const original = get().project
  send('cut')
  const cut = get()
  expect(cut.selectedIds).toEqual(['b', 'a'])
  expect(cut.project.layers[0].redactions).toEqual([])
  expect(clipboardAssetIds()).toEqual([])
  fields.delete('application/x-pixel-studio-layers')
  send('paste')
  const pasted = get()
  const [source, other] = pasted.project.layers
  expect(source.redactions).toEqual([{ ...region, id: expect.any(String) }])
  const id = source.redactions![0].id
  expect(id).not.toBe(region.id)
  expect(pasted.selectedIds).toEqual([redactionKey('a', id)])
  expect(other).toBe(b)
  get().undo()
  expect(get().project).toBe(cut.project)
  expect(get().selectedIds).toBe(cut.selectedIds)
  expectGroupPasteRefused()
  get().undo()
  expect(get().project).toBe(original)
  expect(get().selectedIds).toEqual([childA])
  expect(get().canUndo).toBe(false)
})

it('does not infer a grouped target from a copied child', () => {
  send('copy')
  get().select('a')
  expectGroupPasteRefused()
})

it('keeps the cut target through view changes and saving without moving the other group member', () => {
  send('cut')
  const cut = get()
  cut.zoomTo(1)
  cut.setSnap(!cut.snap)
  cut.markSaved(cut.project)
  send('paste')
  const [first, second] = get().project.layers
  expect(first.redactions).toEqual([{ ...region, id: expect.any(String) }])
  expect(second).toBe(b)
  get().undo()
  expect(get().project).toBe(cut.project)
  expectGroupPasteRefused()
})

it('expires the implicit target after an unrelated paste even if the cut token returns', () => {
  send('cut')
  const token = fields.get('text/plain')!
  fields.clear()
  fields.set('text/plain', 'other clipboard content')
  send('paste', false)
  fields.set('text/plain', token)
  expectGroupPasteRefused()
})

it('rejects the same group after reselection but still honors an explicit child target', () => {
  send('cut')
  get().select(childB)
  get().select('a')
  expectGroupPasteRefused()
  get().select(childB)
  send('paste')
  expect(get().project.layers[0].redactions).toEqual([])
  expect(get().project.layers[1].redactions).toEqual([
    b.redactions![0],
    { ...region, id: expect.any(String) },
  ])
})

it('rejects a changed document even when the selection array survives the edit', () => {
  send('cut')
  const selection = get().selectedIds
  expect(get().patch('b', { x: 80 })).toBe(true)
  expect(get().selectedIds).toBe(selection)
  expectGroupPasteRefused()
})

it('does not revive the implicit target when redo restores both references', () => {
  send('cut')
  const cut = get()
  get().undo()
  get().redo()
  expect(get().project).toBe(cut.project)
  expect(get().selectedIds).toBe(cut.selectedIds)
  expectGroupPasteRefused()
})

it('requires an explicit target after opening a different project with matching IDs', () => {
  send('cut')
  const single = { ...a, id: 'c', groupId: undefined, redactions: [] }
  get().loadProject({ ...get().project, layers: [a, b, single] })
  get().select('a')
  expectGroupPasteRefused()
  get().select('c')
  send('paste')
  const [first, second, target] = get().project.layers
  expect(first).toBe(a)
  expect(second).toBe(b)
  expect(target.redactions).toEqual([{ ...region, id: expect.any(String) }])
})
