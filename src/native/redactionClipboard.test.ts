import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { redactionKey } from '../core/references'
import type { Editor, Layer, Redaction } from '../model'
import { attachClipboard, clipboardAssetIds } from './clipboard'

const editor = {
  selectedId: null as string | null,
  selectedIds: [] as string[],
  privacy: null,
  project: { layers: [] as Layer[] },
  remove: vi.fn<Editor['remove']>((_id, prepare) => prepare?.() ?? false),
  pasteRedaction: vi.fn<Editor['pasteRedaction']>(() => true),
  add: vi.fn<Editor['add']>(() => true),
}
vi.mock('../core/store', () => ({ useEditor: { getState: () => editor } }))

// Same asset, name and local ID; only the selected source identifies the intended child.
function image(id: string, color = '#112233'): Layer {
  const item: Redaction = {
    id: 'r',
    kind: 'brush',
    points: [{ x: 0.25, y: 0.8 }],
    effect: 'solid',
    brushSize: 12,
    strength: 16,
    color,
  }
  return {
    id,
    name: '同名图片',
    assetId: 'a'.repeat(64),
    redactions: [item],
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}

function select(...ids: string[]) {
  editor.selectedIds = ids
  editor.selectedId = ids.at(-1) ?? null
}

const childA = redactionKey('a', 'r')
const childB = redactionKey('b', 'r')
const fields = new Map<string, string>()
const setData = vi.fn((key: string, value: string) => {
  fields.set(key, value)
})
const notify = vi.fn()
const load = vi.fn()
const replace = vi.fn(clipboardAssetIds)
let detach: () => void

function send(type: 'copy' | 'cut' | 'paste', files: File[] = []) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, {
    clipboardData: {
      files,
      setData,
      getData: (key: string) => fields.get(key) ?? '',
      clearData: (key: string) => fields.delete(key),
    },
  })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

beforeEach(() => {
  vi.clearAllMocks()
  fields.clear()
  editor.project.layers = [image('a'), image('b', '#334455')]
  select(childA)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  detach = attachClipboard(load, () => false, notify, replace)
})

afterEach(() => {
  detach()
  vi.unstubAllGlobals()
})

it('copies just the selected child and releases the previous image snapshot before collection', () => {
  select('a')
  expect(send('copy')).toBe(true)
  expect(replace).toHaveLastReturnedWith(['a'.repeat(64)])
  select(childB)
  expect(send('copy')).toBe(true)
  expect(replace).toHaveLastReturnedWith([])
  const token = fields.get('text/plain')
  expect(token).toMatch(/^Pixel Studio · [\da-f-]{36}$/)
  expect(new Set(fields.values())).toEqual(new Set([token]))

  const original = editor.project.layers[1].redactions![0]
  const expected = structuredClone(original)
  original.color = '#ff0000'
  if (original.kind === 'brush') original.points[0].x = 0
  fields.delete('application/x-pixel-studio-layers')
  select('a')
  expect(send('paste')).toBe(true)
  expect(editor.pasteRedaction).toHaveBeenCalledExactlyOnceWith('a', expected)
  editor.pasteRedaction.mock.calls[0][1].color = '#000000'
  select(childB)
  expect(send('paste')).toBe(true)
  expect(editor.pasteRedaction).toHaveBeenLastCalledWith('b', expected)
  expect(editor.add).not.toHaveBeenCalled()
})

it('requires one explicit, editable image or a resolved child, even across projects', () => {
  expect(send('copy')).toBe(true)
  const marker = {
    ...image('label'),
    assetId: undefined,
    redactions: undefined,
    marker: { number: 1, color: '#ffffff' },
  }
  editor.project.layers = [
    image('a'),
    image('b'),
    marker,
    { ...image('c'), locked: true },
    { ...image('d'), visible: false },
  ]
  for (const ids of [
    [],
    ['a', 'b'],
    ['label'],
    ['c'],
    [redactionKey('d', 'r')],
    [redactionKey('a', 'missing')],
  ]) {
    select(...ids)
    expect(send('paste')).toBe(true)
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('单选'))
  }
  expect(editor.pasteRedaction).not.toHaveBeenCalled()
  expect(editor.add).not.toHaveBeenCalled()
  select(childB)
  expect(send('paste')).toBe(true)
  expect(editor.pasteRedaction).toHaveBeenCalledExactlyOnceWith('b', image('a').redactions![0])
})

it('prioritizes an external image and ignores a stale child token', () => {
  send('copy')
  const old = fields.get('text/plain')!
  send('copy')
  const file = new File(['image'], 'paste.png', { type: 'image/png' })
  expect(send('paste', [file])).toBe(true)
  expect(load).toHaveBeenCalledExactlyOnceWith([file])
  fields.clear()
  fields.set('text/plain', old)
  expect(send('paste')).toBe(false)
  expect(editor.pasteRedaction).not.toHaveBeenCalled()
})

it('cuts only the composite child key after store preflight, without expanding its group', () => {
  for (const layer of editor.project.layers) layer.groupId = 'group'
  editor.remove.mockReturnValueOnce(false)
  expect(send('cut')).toBe(true)
  expect(setData).not.toHaveBeenCalled()
  expect(send('cut')).toBe(true)
  expect(editor.remove).toHaveBeenLastCalledWith(childA, expect.any(Function))
  expect(clipboardAssetIds()).toEqual([])
  select(childB)
  expect(send('paste')).toBe(true)
  expect(editor.pasteRedaction).toHaveBeenCalledExactlyOnceWith('b', image('a').redactions![0])
})

it.each(['hidden source', 'locked source', 'locked child'])('blocks child cut: %s', (reason) => {
  const source = editor.project.layers[0]
  if (reason === 'hidden source') source.visible = false
  if (reason === 'locked source') source.locked = true
  if (reason === 'locked child') source.redactions![0].layerState = { locked: true }
  expect(send('cut')).toBe(true)
  expect(editor.remove).not.toHaveBeenCalled()
  expect(setData).not.toHaveBeenCalled()
  expect(send('copy')).toBe(true)
  expect(clipboardAssetIds()).toEqual([])
})

it('blocks the whole group cut for a locked child but preserves its state on image copy', () => {
  for (const layer of editor.project.layers) layer.groupId = 'group'
  editor.project.layers[1].redactions![0].layerState = { locked: true, hidden: true }
  select('a')
  expect(send('cut')).toBe(true)
  expect(editor.remove).not.toHaveBeenCalled()
  expect(setData).not.toHaveBeenCalled()
  expect(send('copy')).toBe(true)
  expect(clipboardAssetIds()).toEqual(['a'.repeat(64)])
  expect(send('paste')).toBe(true)
  const [a, b] = editor.add.mock.calls[0][0]
  expect(a.redactions![0].id).not.toBe(b.redactions![0].id)
  expect(b.redactions![0].layerState).toEqual({ locked: true, hidden: true })
})

it.each(['ignored', 'throws'])(
  'keeps the previous image and aborts child cut when writing %s',
  (fault) => {
    select('b')
    send('copy')
    const previous = new Map(fields)
    select(childA)
    setData.mockImplementationOnce(() => {
      if (fault === 'throws') throw Error('write denied')
    })
    expect(send('cut')).toBe(true)
    expect(editor.remove).toHaveReturnedWith(false)
    expect(fields).toEqual(previous)
    expect(clipboardAssetIds()).toEqual(['a'.repeat(64)])
    expect(send('paste')).toBe(true)
    expect(editor.add).toHaveBeenCalledOnce()
    expect(editor.pasteRedaction).not.toHaveBeenCalled()
  },
)
