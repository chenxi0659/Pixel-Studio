import { getEventListeners } from 'node:events'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { attachClipboard, clipboardAssetIds, copyPng } from './clipboard'
import type { Layer } from '../model'

const editor = vi.hoisted(() => ({
  selectedId: 'a',
  selectedIds: ['b', 'a'],
  cropDraft: null as object | null,
  project: { version: 1, width: 640, height: 480, layers: [] as Layer[] },
  remove: vi.fn((_id: string, prepare: () => boolean) => prepare()),
  add: vi.fn(),
}))
vi.mock('../core/store', () => ({ useEditor: { getState: () => editor } }))

function layer(id: string): Layer {
  return {
    id,
    assetId: id.repeat(64),
    groupId: 'original',
    name: id,
    x: 0,
    y: 10,
    width: 10,
    height: 10,
    rotation: 45,
    opacity: 1,
    visible: true,
    mask: 'heart',
    crop: { x: 0.1, y: 0.2, width: 0.4, height: 0.4 },
  }
}
const load = vi.fn(),
  notify = vi.fn(),
  busy = vi.fn(() => false)
let detach: () => void
let fields: Map<string, string>
function clipboardEvent(
  type: string,
  files: File[],
  setData: (key: string, value: string) => unknown,
  getData = (key: string) => fields.get(key) ?? '',
) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, {
    clipboardData: {
      files,
      setData,
      getData,
      clearData: (key?: string) => (key ? fields.delete(key) : fields.clear()),
    },
  })
  return event
}
function sendWithReader(type: string, read: (key: string) => string) {
  const event = clipboardEvent(type, [], fields.set.bind(fields), read)
  // Call directly so a thrown reader fails this test synchronously.
  const [handle] = getEventListeners(window, type)
  handle.call(window, event)
  return event.defaultPrevented
}
function dispatch(type: string, files: File[] = [], setData = fields.set.bind(fields)) {
  const event = clipboardEvent(type, files, setData)
  window.dispatchEvent(event)
  return event.defaultPrevented
}
beforeEach(() => {
  vi.clearAllMocks()
  editor.project.layers = [layer('a'), layer('b')]
  editor.cropDraft = null
  fields = new Map()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  detach = attachClipboard(load, busy, notify)
})
afterEach(() => {
  detach()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('unlocks after a stalled OS write without racing a pending clipboard export', async () => {
  vi.useFakeTimers()
  let finishWrite!: () => void
  const pending = new Promise<void>((resolve) => (finishWrite = resolve))
  const write = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { write } })
  vi.stubGlobal('ClipboardItem', class {})
  let finishEncoding!: (blob: Blob) => void
  const encoding = new Promise<Blob>((resolve) => (finishEncoding = resolve))
  const render = vi.fn(() => encoding)
  const first = copyPng(render)
  expect(write).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(vi.getTimerCount()).toBe(0)
  finishEncoding(new Blob(['pixels'], { type: 'image/png' }))
  const timedOut = expect(first).rejects.toThrow('仍可能稍后写入')
  await vi.advanceTimersByTimeAsync(30_000)
  await timedOut
  await expect(copyPng(render)).rejects.toThrow('上次复制')
  expect(render).toHaveBeenCalledOnce()
  expect(dispatch('cut')).toBe(true)
  expect(editor.remove).not.toHaveBeenCalled()
  expect(fields.size).toBe(0)
  finishWrite()
  await vi.advanceTimersByTimeAsync(0)
  await expect(copyPng(render)).resolves.toBeUndefined()
  expect(write).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('preserves stacking and crop, pins assets before cutting, and remaps groups per paste', () => {
  editor.remove.mockImplementationOnce((_id, prepare) => {
    expect(prepare()).toBe(true)
    expect(clipboardAssetIds()).toEqual(['a'.repeat(64), 'b'.repeat(64)])
    return true
  })
  expect(dispatch('cut')).toBe(true)
  expect(editor.remove).toHaveBeenCalledWith('a', expect.any(Function))
  expect(fields.get('text/plain')).not.toContain('a'.repeat(64))
  editor.project.layers[0].crop!.width = 0.9
  fields.delete('application/x-pixel-studio-layers')
  dispatch('paste')
  dispatch('paste')
  const [a, b] = editor.add.mock.calls[0][0] as Layer[]
  expect(a).toMatchObject({
    assetId: 'a'.repeat(64),
    x: 24,
    y: 34,
    mask: 'heart',
    crop: { width: 0.4 },
  })
  expect(b.assetId).toBe('b'.repeat(64))
  expect(a.groupId).toBe(b.groupId)
  expect(a.groupId).not.toBe('original')
  expect(a.groupId).not.toBe(editor.add.mock.calls[1][0][0].groupId)
  expect(editor.add).toHaveBeenCalledTimes(2)
  expect(editor.add).toHaveBeenNthCalledWith(1, [a, b], 'paste')
  expect(new Set([a.id, b.id, 'a', 'b']).size).toBe(4)
})
it('ignores stale text and prefers external images', () => {
  dispatch('copy')
  const old = fields.get('text/plain')!
  dispatch('copy')
  const file = new File(['sample'], 'image.png', { type: 'image/png' })
  dispatch('paste', [file, new File(['text'], 'note.txt')])
  expect(load).toHaveBeenCalledWith([file])
  fields.clear()
  fields.set('text/plain', old)
  expect(dispatch('paste')).toBe(false)
  expect(editor.add).not.toHaveBeenCalled()
})
it('never cuts locked layers or deletes after a clipboard write error', () => {
  editor.project.layers[1].locked = true
  dispatch('cut')
  expect(editor.remove).not.toHaveBeenCalled()
  editor.project.layers[1].locked = false
  dispatch('cut', [], () => {
    throw Error()
  })
  expect(editor.remove).toHaveReturnedWith(false)
  expect(notify).toHaveBeenCalledTimes(2)
})

it('1F keeps the original snapshot when the event silently ignores a write', () => {
  dispatch('copy')
  editor.project.layers = [layer('a')]
  expect(dispatch('cut', [], () => fields)).toBe(true)
  expect(editor.remove).toHaveReturnedWith(false)
  expect(notify).toHaveBeenLastCalledWith('无法写入剪贴板，图层已保留')
  expect(dispatch('paste')).toBe(true)
  expect(editor.add.mock.calls[0][0]).toHaveLength(2)
})

it.each(['structuredClone throws', 'randomUUID throws', 'old UUID and ignored write'])(
  'keeps the layers and the previous clipboard snapshot when cutting fails: %s',
  (fault) => {
    const oldId = crypto.randomUUID()
    const uuid = vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(oldId)
    expect(dispatch('copy')).toBe(true)
    const previous = new Map(fields)
    notify.mockClear()
    editor.project.layers = [{ ...layer('a'), assetId: 'c'.repeat(64) }]
    const setData = vi.fn(fields.set.bind(fields))
    if (fault === 'structuredClone throws') {
      vi.spyOn(globalThis, 'structuredClone').mockImplementationOnce(() => {
        throw new RangeError('Cannot clone snapshot')
      })
    } else if (fault === 'randomUUID throws') {
      uuid.mockImplementationOnce(() => {
        throw new Error('Cannot create token')
      })
    } else {
      uuid.mockReturnValueOnce(oldId)
      setData.mockImplementation(() => fields)
    }

    // Node's EventTarget rethrows listener exceptions on the next tick. Keep failures in this test.
    const [cut] = getEventListeners(window, 'cut')
    const event = clipboardEvent('cut', [], setData)
    cut.call(window, event)
    expect(event.defaultPrevented).toBe(true)
    expect(setData).not.toHaveBeenCalled()
    expect(fields).toEqual(previous)
    // The store calls prepare() during remove, and only deletes on a true return.
    expect(editor.remove).not.toHaveReturnedWith(true)
    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/无法|失败|保留/))
    expect(clipboardAssetIds()).toEqual(['a'.repeat(64), 'b'.repeat(64)])
    expect(dispatch('paste')).toBe(true)
    expect(editor.add).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ name: 'a' }), expect.objectContaining({ name: 'b' })],
      'paste',
    )
  },
)

it('rolls back both clipboard MIME values after a partial write', () => {
  expect(dispatch('copy')).toBe(true)
  const previousSnapshot = clipboardAssetIds()
  notify.mockClear()
  fields.set('text/plain', 'previous plain reference')
  fields.set('application/x-pixel-studio-layers', 'previous layer reference')
  const previous = new Map(fields)
  const partial = vi.fn((key: string, value: string) => {
    fields.set(key, key === 'text/plain' && value.startsWith('Pixel Studio') ? value.slice(0, 8) : value)
  })
  const [copy] = getEventListeners(window, 'copy')
  const event = clipboardEvent('copy', [], partial)
  copy.call(window, event)
  expect(event.defaultPrevented).toBe(true)
  expect(fields).toEqual(previous)
  expect(editor.remove).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledExactlyOnceWith('无法写入剪贴板，图层已保留')
  expect(clipboardAssetIds()).toEqual(previousSnapshot)
})

it('accepts a matching plain reference when the custom MIME is stale', () => {
  expect(dispatch('copy')).toBe(true)
  const token = fields.get('text/plain')
  fields.set('application/x-pixel-studio-layers', 'stale custom reference')
  expect(dispatch('paste')).toBe(true)
  expect(fields.get('text/plain')).toBe(token)
  expect(editor.add).toHaveBeenCalledOnce()
})

it.each(['copy', 'cut'])('confirms %s through plain text when custom reads throw', (type) => {
  const plainOnly = (key: string) => {
    if (key !== 'text/plain') throw Error('Unsupported MIME')
    return fields.get(key) ?? ''
  }
  expect(sendWithReader(type, plainOnly)).toBe(true)
  expect(fields.get('text/plain')).toMatch(/^Pixel Studio/)
  if (type === 'cut') expect(editor.remove).toHaveReturnedWith(true)
  expect(sendWithReader('paste', plainOnly)).toBe(true)
  expect(editor.add).toHaveBeenCalledOnce()
})

it.each(['application/x-pixel-studio-layers', null])(
  'pastes only with a readable matching reference when plain reads throw (readable: %s)',
  (readable) => {
    dispatch('copy')
    const handled = sendWithReader('paste', (key) => {
      if (key !== readable) throw Error('Unreadable MIME')
      return fields.get(key) ?? ''
    })
    expect(handled).toBe(readable !== null)
    expect(editor.add).toHaveBeenCalledTimes(readable ? 1 : 0)
  },
)

it('refuses a cut when the plain write cannot be confirmed', () => {
  dispatch('copy')
  const previous = new Map(fields)
  editor.project.layers = [layer('a')]
  sendWithReader('cut', (key) => {
    if (key === 'text/plain' && fields.get(key) !== previous.get(key)) throw Error('Readback failed')
    return fields.get(key) ?? ''
  })
  expect(editor.remove).toHaveReturnedWith(false)
  expect(fields).toEqual(previous)
  expect(dispatch('paste')).toBe(true)
  expect(editor.add.mock.calls[0][0]).toHaveLength(2)
})

it('leaves clipboard events alone while busy, cropping, editing input or after detach', () => {
  busy.mockReturnValueOnce(true)
  expect(dispatch('copy')).toBe(false)
  editor.cropDraft = {}
  expect(dispatch('cut')).toBe(false)
  editor.cropDraft = null
  vi.stubGlobal('HTMLElement', EventTarget)
  Object.assign(window, { closest: () => true })
  expect(dispatch('copy')).toBe(false)
  detach()
  vi.stubGlobal('HTMLElement', class {})
  expect(dispatch('copy')).toBe(false)
})
