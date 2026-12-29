import { expect, it, onTestFinished, vi } from 'vitest'
import { onEditError, useEditor } from '../core/store'
import type { Layer } from '../model'
import { attachClipboard } from './clipboard'

// Exercise the real manifest and ZIP limits without allocating the image bytes.
vi.mock('../assets', () => ({
  getAsset: () => ({ file: { name: 'image.png', type: 'image/png', size: 64 * 1024 * 1024 } }),
}))

const get = useEditor.getState

function image(id: string, source = id): Layer {
  return {
    id,
    assetId: source.repeat(64),
    name: id,
    x: 10,
    y: 10,
    width: 20,
    height: 20,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}

it('preserves redo on oversize paste and retries with shared assets in one selection update', () => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  const fields = new Map<string, string>()
  function send(type: 'copy' | 'paste') {
    const event = new Event(type, { cancelable: true })
    Object.assign(event, {
      clipboardData: {
        files: [],
        setData: fields.set.bind(fields),
        getData: fields.get.bind(fields),
      },
    })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  }
  const notify = vi.fn()
  const error = vi.fn()
  const detach = attachClipboard(vi.fn(), () => false, notify)
  const stopErrors = onEditError(error)
  onTestFinished(() => {
    detach()
    stopErrors()
    get().reset()
    vi.unstubAllGlobals()
  })

  const board = { ...get().project, layers: [image('a'), image('b')] }
  get().loadProject(board)
  get().selectMany(['b', 'a'])
  send('copy')
  notify.mockClear()

  // Four distinct 64 MiB sources plus the manifest exceed the archive budget.
  get().loadProject({ ...board, layers: [image('c'), image('d'), image('e', 'a')] })
  get().selectMany(['e', 'c'])
  get().remove('d')
  const smaller = get().project
  get().undo()
  const before = get()
  expect(before).toMatchObject({ selectedIds: ['e', 'c'], dirty: false, canRedo: true })
  const updates = vi.fn()
  onTestFinished(useEditor.subscribe(updates))
  send('paste')
  expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^无法粘贴图层：.*256 MiB/))
  expect(notify).not.toHaveBeenCalled()
  expect(updates).not.toHaveBeenCalled()
  expect(get()).toBe(before)

  // Redo frees one source; the destination already references 'a' through 'e'.
  get().redo()
  expect(get().project).toBe(smaller)
  updates.mockClear()
  send('paste')
  expect(error).toHaveBeenCalledOnce()
  expect(updates).toHaveBeenCalledOnce()
  const pasted = get()
  expect(pasted.project.layers.map((layer) => layer.name)).toEqual(['c', 'e', 'a', 'b'])
  const ids = pasted.project.layers.slice(2).map((layer) => layer.id)
  expect(pasted.selectedIds).toEqual(ids)
  expect(pasted.selectedId).toBe(ids[1])
  get().undo()
  expect(get().project).toBe(smaller)
  expect(get().selectedIds).toEqual(['e', 'c'])
  get().redo()
  expect(get().project).toBe(pasted.project)
  expect(get().selectedIds).toEqual(ids)
})
