import { expect, it, onTestFinished, vi } from 'vitest'
import { onEditError, useEditor } from '../core/store'
import type { Layer } from '../model'
import { captureProject } from '../project'
import { MAX_MANIFEST_BYTES } from '../project/archive'
import { prepareManifest } from '../project/pack'
import { attachClipboard, clipboardAssetIds } from './clipboard'

// Exercise the real manifest and ZIP limits without allocating the image bytes.
vi.mock('../assets', () => ({
  getAsset: () => ({ file: { name: 'image.png', type: 'image/png', size: 1024 ** 3 } }),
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

function clipboard() {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  const fields = new Map<string, string>()
  const setData = vi.fn(fields.set.bind(fields))
  function send(type: 'copy' | 'cut' | 'paste') {
    const event = new Event(type, { cancelable: true })
    Object.assign(event, {
      clipboardData: {
        files: [],
        setData,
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
    vi.restoreAllMocks()
  })
  return { send, error, notify, setData }
}

function loadCutBoundary(over: number) {
  const source: Layer = {
    ...image('a'),
    id: crypto.randomUUID(),
    name: '',
    x: 9,
    redactions: [
      {
        id: 'r', kind: 'brush', points: [{ x: 0.2, y: 0.7 }], effect: 'solid',
        color: '#112233', strength: 20, brushSize: 12,
      },
    ],
  }
  const board = { ...get().project, width: 640, height: 480, layers: [source] }
  // Remapping 'r' to a UUID adds 35 bytes. Moving x from 9 to 33 adds one more.
  const size = prepareManifest(captureProject(board)).byteLength
  source.name = 'x'.repeat(MAX_MANIFEST_BYTES - size - 36 + over)
  get().loadProject(board)
  get().select(source.id)
  return source
}

it('refuses a cut one byte over the paste limit before replacing the previous token', () => {
  const { send, error, notify, setData } = clipboard()
  get().add([image('b')])
  send('copy')
  setData.mockClear()
  notify.mockClear()
  const source = loadCutBoundary(1)
  expect(get().remove(source.id)).toBe(true)
  const empty = get().project
  get().undo()
  const before = get()
  expect(before.canRedo).toBe(true)
  send('cut')
  expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/剪切.*清单条目大小/))
  expect(setData).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
  expect(get()).toBe(before)
  expect(clipboardAssetIds()).toEqual([image('b').assetId])
  get().redo()
  expect(get().project).toBe(empty)
  send('paste')
  expect(get().project.layers.map((layer) => layer.name)).toEqual(['b'])
})

it('allows a cut and paste when the remapped layer fills exactly 4 MiB', () => {
  const { send, error } = clipboard()
  const source = loadCutBoundary(0)
  send('cut')
  expect(get().project.layers).toHaveLength(0)
  send('paste')
  expect(error).not.toHaveBeenCalled()
  const [copy] = get().project.layers
  expect(copy.id).not.toBe(source.id)
  expect(copy.redactions![0].id).not.toBe('r')
  expect(copy.x).toBe(33)
  expect(prepareManifest(captureProject(get().project))).toHaveLength(MAX_MANIFEST_BYTES)
})

it.each(['x', 'y'] as const)('skips the offset for the entire batch only on overflowing %s', (axis) => {
  const { send, error } = clipboard()
  const safe = axis === 'x' ? 'y' : 'x'
  const first = { ...image('a'), groupId: 'g', [safe]: 1e9 - 24 }
  const last = { ...image('b'), groupId: 'g', [axis]: 1e9 - 23 }
  get().add([first, last])
  send('cut')
  expect(get().project.layers).toHaveLength(0)
  send('paste')
  expect(error).not.toHaveBeenCalled()
  expect(get().project.layers.map((layer) => [layer[axis], layer[safe]])).toEqual([
    [10, 1e9],
    [1e9 - 23, 34],
  ])
})

it('preserves redo on oversize paste and retries with shared assets in one selection update', () => {
  const { send, error, notify } = clipboard()
  const board = { ...get().project, layers: [image('a'), image('b')] }
  get().loadProject(board)
  get().selectMany(['b', 'a'])
  send('copy')
  notify.mockClear()

  // Four distinct 1 GiB sources plus the manifest exceed the archive budget.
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
  expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^无法粘贴图层：.*ZIP32/))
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

it('pastes legacy regions into a different project twice without reusing object IDs', () => {
  const { send } = clipboard()
  const source: Layer = {
    ...image('a'),
    groupId: 'old',
    locked: true,
    visible: false,
    redactions: [
      {
        id: 'r', kind: 'brush', points: [{ x: 0.2, y: 0.7 }], effect: 'solid',
        color: '#112233', strength: 20, brushSize: 12,
      },
    ],
  }
  get().loadProject({ ...get().project, layers: [source, { ...source, id: 'b' }] })
  get().select('a')
  send('copy')
  expect(clipboardAssetIds()).toEqual([source.assetId])
  const destination = { ...get().project, layers: [{ ...image('a'), groupId: 'old' }] }
  get().loadProject(destination)
  send('paste')
  const once = get().project
  send('paste')
  const twice = get().project
  const copies = twice.layers.slice(1)
  expect(copies).toHaveLength(4)
  const groups = copies.map((l) => l.groupId)
  expect(groups).toEqual([groups[0], groups[0], groups[2], groups[2]])
  expect(new Set(['old', ...groups]).size).toBe(3)
  expect(new Set(['r', ...copies.map((l) => l.redactions![0].id)]).size).toBe(5)
  for (const copy of copies) {
    expect(copy).toMatchObject({ name: 'a', x: 34, y: 34, locked: true, visible: false })
    expect(copy.assetId).toBe(source.assetId)
    expect(copy.redactions![0]).toEqual({ ...source.redactions![0], id: expect.any(String) })
  }
  expect(get().selectedIds).toEqual(copies.slice(-2).map((l) => l.id))
  get().undo()
  expect(get().project).toBe(once)
  get().redo()
  expect(get().project).toBe(twice)
})

it('rejects a colliding ID source without dropping the snapshot or redo, then retries', () => {
  const { send, notify } = clipboard()
  const id = crypto.randomUUID()
  get().add([{ ...image('a'), groupId: id }])
  send('copy')
  get().remove('a')
  get().undo()
  const before = get()
  notify.mockClear()
  const generate = vi.spyOn(crypto, 'randomUUID').mockReturnValue(id)
  send('paste')
  expect(get()).toBe(before)
  expect(notify).toHaveBeenCalledWith(expect.stringMatching(/无法粘贴图层/))
  generate.mockRestore()
  send('paste')
  expect(get().project.layers).toHaveLength(2)
  expect(get().project.layers[1].groupId).not.toBe(id)
})

// A tiny test container exercises real cut rollback without a multi-GiB fixture.
vi.mock('../project/limits', () => ({ MAX_MANIFEST_BYTES: 4 * 1024 * 1024, MAX_LAYERS: 10_000 }))
