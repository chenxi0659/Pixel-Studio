import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { attachClipboard, clipboardAssetIds, copyPng } from './clipboard'
import type { Layer } from '../model'

const editor = vi.hoisted(() => ({
  selectedId: 'a',
  selectedIds: ['b', 'a'],
  cropDraft: null as object | null,
  project: { layers: [] as Layer[] },
  remove: vi.fn(),
  add: vi.fn(),
  selectMany: vi.fn(),
}))
vi.mock('../core/store', () => ({ useEditor: { getState: () => editor } }))

function layer(id: string): Layer {
  return {
    id,
    assetId: 'asset' + id,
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
    crop: { x: 1, y: 2, width: 4, height: 4 },
  }
}
const load = vi.fn(),
  notify = vi.fn(),
  busy = vi.fn(() => false)
let detach: () => void
let fields: Map<string, string>
function dispatch(type: string, files: File[] = [], setData = fields.set.bind(fields)) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, {
    clipboardData: { files, setData, getData: (key: string) => fields.get(key) ?? '' },
  })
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
  editor.remove.mockImplementationOnce(() =>
    expect(clipboardAssetIds()).toEqual(['asseta', 'assetb']),
  )
  expect(dispatch('cut')).toBe(true)
  expect(editor.remove).toHaveBeenCalledWith('a')
  expect(fields.get('text/plain')).not.toContain('asseta')
  editor.project.layers[0].crop!.width = 9
  fields.delete('application/x-pixel-studio-layers')
  dispatch('paste')
  dispatch('paste')
  const [a, b] = editor.add.mock.calls[0][0] as Layer[]
  expect(a).toMatchObject({ assetId: 'asseta', x: 24, y: 34, mask: 'heart', crop: { width: 4 } })
  expect(b.assetId).toBe('assetb')
  expect(a.groupId).toBe(b.groupId)
  expect(a.groupId).not.toBe('original')
  expect(a.groupId).not.toBe(editor.add.mock.calls[1][0][0].groupId)
  expect(editor.selectMany).toHaveBeenCalledWith([a.id, b.id])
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
  editor.project.layers[1].locked = false
  dispatch('cut', [], () => {
    throw Error()
  })
  expect(editor.remove).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledTimes(2)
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
