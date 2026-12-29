import { PNG } from 'pngjs'
import { afterEach, expect, it, vi } from 'vitest'
import { collect, getAsset, importLayer } from '../src/assets'
import { onAssetReferencesChanged, onEditError, retainedIds, useEditor } from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Layer, Project, Region } from '../src/model'
import { attachClipboard, clipboardAssetIds } from '../src/native/clipboard'
import { createTextLayer } from '../src/text'

const get = useEditor.getState
const board = (...layers: Layer[]): Project => ({ version: 1, width: 640, height: 480, layers })
const marker = (id: string) => ({ ...makeMarker(defaultMarker, 1, { x: 100, y: 100 }), id })

afterEach(() => {
  get().reset()
  collect(new Set())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function photo() {
  // Keep the actual asset registry, content ID, file and object URL. Only decoding needs a DOM.
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      async decode() {}
    },
  )
  const bytes = Uint8Array.from(PNG.sync.write(new PNG({ width: 1, height: 1 })))
  return importLayer(new File([bytes], 'original.png', { type: 'image/png' }), board(), 0)
}

it('pins a cut image across projects until both the clipboard and redo release it', async () => {
  const image = await photo()
  const asset = getAsset(image.assetId!)
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  const groupId = crypto.randomUUID()
  const text = { ...createTextLayer(1, 40, 40), groupId }
  const source = board(marker(groupId), { ...image, groupId, x: -100 }, text)
  const target = board(marker(image.id))
  const e = get()
  e.loadProject(source)
  e.requestTextEdit(text.id)

  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { querySelector: () => null })
  vi.stubGlobal('HTMLElement', class {})
  const fields = new Map<string, string>()
  function send(type: 'cut' | 'copy' | 'paste') {
    const event = new Event(type, { cancelable: true })
    Object.assign(event, {
      clipboardData: {
        files: [],
        getData: fields.get.bind(fields),
        setData: fields.set.bind(fields),
      },
    })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  }

  // Mirror the two collection triggers in main.tsx, including replacement without an edit.
  const sweep = () => collect(new Set([...retainedIds(), ...clipboardAssetIds()]))
  const unsubscribe = onAssetReferencesChanged(sweep)
  const detach = attachClipboard(vi.fn(), () => false, vi.fn(), sweep)
  try {
    send('cut')
    expect(get().project.layers).toEqual([source.layers[0]])
    expect(get().selectedIds).toEqual([groupId])
    e.undo()
    expect(get().project).toBe(source)
    expect(get().selectedIds).toEqual([text.id])
    e.redo()
    e.loadProject(target)
    e.select(image.id)
    expect(retainedIds().size).toBe(0)
    expect(clipboardAssetIds()).toEqual([asset.id])
    expect(getAsset(asset.id)).toBe(asset)

    send('paste')
    const pasted = get().project
    const [original, picture, label] = pasted.layers
    expect(original).toBe(target.layers[0])
    expect(picture.assetId).toBe(asset.id)
    expect(picture.groupId).toBeDefined()
    expect(picture.groupId).toBe(label.groupId)
    const ids = [groupId, picture.groupId, image.id, picture.id, text.id, label.id]
    expect(new Set(ids).size).toBe(ids.length)
    expect(get().selectedIds).toEqual([picture.id, label.id])
    e.undo()
    expect(get().project).toBe(target)
    send('copy')
    expect(clipboardAssetIds()).toEqual([])
    expect(getAsset(asset.id)).toBe(asset)
    e.redo()
    expect(get().project).toBe(pasted)
    e.undo()
    expect(revoke).not.toHaveBeenCalled()
    expect(e.patch(image.id, { rotation: 10 })).toBe(true)
    expect(get().canRedo).toBe(false)
    expect(revoke).toHaveBeenCalledExactlyOnceWith(asset.image.src)
    expect(() => getAsset(asset.id)).toThrow('找不到图片素材')
  } finally {
    detach()
    unsubscribe()
  }
})

it('retries occupied layer and group IDs before grouping, leaving the older group intact', () => {
  const groupId = crypto.randomUUID()
  const occupied = crypto.randomUUID()
  const pair = [marker(occupied), marker('other')].map((layer) => ({ ...layer, groupId }))
  const e = get()
  e.loadProject(board(...pair, marker('__proto__'), marker('constructor')))
  e.selectMany(['constructor', '__proto__'])
  vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(occupied).mockReturnValueOnce(groupId)
  e.group()
  e.select('__proto__')
  expect(get().selectedIds).toEqual(['constructor', '__proto__'])
  expect(get().project.layers[2].groupId).not.toBe(occupied)
  expect(e.remove('__proto__')).toBe(true)
  expect(get().project.layers).toEqual(pair)
})

it('discards the whole duplicate when a later member keeps drawing the new group ID', () => {
  const e = get()
  const pair = [marker('a'), marker('b')].map((layer) => ({ ...layer, groupId: 'original' }))
  e.loadProject(board(...pair))
  e.select('a')
  e.remove('a')
  const removed = get().project
  e.undo()
  const before = get()
  const error = vi.fn()
  const stop = onEditError(error)
  const first = crypto.randomUUID()
  const group = crypto.randomUUID()
  vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(first).mockReturnValue(group)
  try {
    e.duplicate('a')
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('无法复制图层'))
    expect(get()).toBe(before)
    e.redo()
    expect(get().project).toBe(removed)
  } finally {
    stop()
  }
})

it('retries a local region collision and selects only the newly added region', async () => {
  const e = get()
  const old = crypto.randomUUID()
  const region: Region = { kind: 'brush', points: [{ x: 0.3, y: 0.7 }] }
  const image = await photo()
  e.loadProject(board(image))
  e.select(image.id)
  e.beginPrivacy()
  vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(old).mockReturnValueOnce(old)
  e.addRedaction(region)
  const once = get().project
  e.addRedaction(region)
  const [first, second] = get().project.layers[0].redactions!
  expect(first.id).toBe(old)
  expect(second.id).not.toBe(old)
  expect(get().privacy?.activeId).toBe(second.id)
  e.undo()
  expect(get().project).toBe(once)
  expect(get().privacy?.activeId).toBeNull()
})
