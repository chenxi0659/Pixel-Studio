import { afterEach, expect, it, vi } from 'vitest'
import {
  addPack,
  readLibrary,
  removePack,
  setFavorite,
  type LocalMaterial,
  type MaterialPack,
} from '../src/library/storage'

const png = { type: 'image/png' }
const builtIn = 'frame-film'
const material = (): LocalMaterial => ({
  id: `custom-${crypto.randomUUID()}`,
  file: new File(['image'], '图.png', png),
  thumbnail: new Blob(['thumb'], png),
  width: 3,
  height: 2,
})
const pack = (name: string): MaterialPack => ({
  id: crypto.randomUUID(),
  name,
  items: [material()],
})
const first = pack('夏日')
const second = pack('秋日')
const local = first.items[0].id

function records(packs: MaterialPack[], favorites: string[] = []) {
  return [...packs, { id: 'index', packs: packs.map((p) => p.id), favorites }]
}

// Drive the request callbacks only. Browser tests cover real persistence and locking.
type Handler = (() => void) | undefined
function requests(rows: unknown[] = [], complete = true) {
  const read: { result: unknown[]; onsuccess?: Handler } = { result: structuredClone(rows) }
  const store = {
    keyPath: 'id',
    getAll: vi.fn(() => {
      queueMicrotask(() => {
        read.onsuccess?.()
        if (complete && !tx.abort.mock.calls.length) tx.oncomplete?.()
      })
      return read
    }),
    put: vi.fn(),
    add: vi.fn(),
    delete: vi.fn(),
  }
  const tx = {
    objectStore: () => store,
    abort: vi.fn(),
    oncomplete: undefined as Handler,
    onabort: undefined as Handler,
  }
  const db = { transaction: vi.fn(() => tx), close: vi.fn() }
  const open = {
    result: db,
    transaction: tx,
    onsuccess: undefined as Handler,
    onblocked: undefined as Handler,
    onupgradeneeded: undefined as Handler,
  }
  vi.stubGlobal('indexedDB', {
    open: () => {
      queueMicrotask(() => open.onsuccess?.())
      return open
    },
  })
  return { db, open, store, tx }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('distinguishes an empty library from denied access and closes a late blocked open', async () => {
  vi.stubGlobal('indexedDB', undefined)
  await expect(readLibrary()).rejects.toThrow('无法读写')
  const { db, open, tx } = requests()
  const blocked = setFavorite(builtIn, true)
  open.onblocked?.()
  open.onupgradeneeded?.()
  await expect(blocked).rejects.toThrow('占用')
  expect(tx.abort).toHaveBeenCalledOnce()
  expect(db.close).toHaveBeenCalledOnce()
  expect(db.transaction).not.toHaveBeenCalled()
  const empty = requests()
  await expect(readLibrary()).resolves.toEqual({ packs: [], favorites: [] })
  expect(empty.db.transaction).toHaveBeenCalledWith('library', 'readonly', { durability: 'strict' })
})

it('uses the latest readwrite snapshot and only adds the new files and index', async () => {
  const { db, store } = requests(records([first], [local]))
  const item = material()
  const name = '🌊'.repeat(32)
  const adding = addPack(` ${name} `, [item])
  item.width = 0
  const { packs, favorites } = await adding
  expect(packs[0].name).toBe(first.name)
  expect(packs[1].name).toBe(name)
  expect(packs[1].items[0].width).toBe(3)
  expect(packs[1].items[0].file).toBeInstanceOf(File)
  expect(packs[1].items[0].thumbnail).toBeInstanceOf(Blob)
  expect(favorites).toEqual([local])
  expect(db.transaction).toHaveBeenCalledExactlyOnceWith('library', 'readwrite', {
    durability: 'strict',
  })
  expect(store.add).toHaveBeenCalledExactlyOnceWith(packs[1])
  expect(store.put).toHaveBeenCalledExactlyOnceWith({
    id: 'index',
    packs: [first.id, packs[1].id],
    favorites: [local],
  })
})

it('rejects hidden names, duplicate names after trimming and repeated material IDs', async () => {
  const { store } = requests(records([first]))
  for (const name of [' ', '包'.repeat(33), '\t包', 'a\u200b', '\u2800', '\ufeffA', 'A\u202e'])
    await expect(addPack(name, [material()])).rejects.toThrow('名称')
  await expect(addPack(' 夏日 ', [material()])).rejects.toThrow('同名')
  await expect(addPack('冬', first.items)).rejects.toThrow('重复')
  expect(store.add).not.toHaveBeenCalled()
  expect(store.put).not.toHaveBeenCalled()
  const spaced = requests(records([pack('秋日 旅行')]))
  await expect(addPack('秋日  旅行', [material()])).rejects.toThrow('同名')
  expect(spaced.store.add).not.toHaveBeenCalled()
  expect(spaced.store.put).not.toHaveBeenCalled()
})

it('handles favorite intent idempotently, retaining other windows’ changes', async () => {
  const { store } = requests(records([first], [builtIn]))
  expect((await setFavorite(builtIn, true)).favorites).toEqual([builtIn])
  expect(store.put).not.toHaveBeenCalled()
  expect((await setFavorite(local, true)).favorites).toEqual([builtIn, local])
  expect(store.add).not.toHaveBeenCalled()
  requests(records([first], [builtIn, local]))
  expect((await setFavorite(builtIn, false)).favorites).toEqual([local])
  const stale = requests(records([], [builtIn]))
  await expect(setFavorite(local, true)).rejects.toThrow('不存在')
  expect(stale.store.put).not.toHaveBeenCalled()
})

it('deletes the selected pack and its favorites together', async () => {
  const remaining = [builtIn, second.items[0].id]
  const { store, db } = requests(records([first, second], [local, ...remaining]))
  const state = await removePack(first.id)
  expect(state.packs.map((p) => p.id)).toEqual([second.id])
  expect(state.favorites).toEqual(remaining)
  expect(db.transaction).toHaveBeenCalledOnce()
  expect(store.delete).toHaveBeenCalledExactlyOnceWith(first.id)
  expect(store.put).toHaveBeenCalledExactlyOnceWith({
    id: 'index',
    packs: [second.id],
    favorites: remaining,
  })
})

it('accepts personal photos beyond the old pixel and byte ceilings', async () => {
  const item = material()
  const chunk = new Blob([new Uint8Array(1024 * 1024)])
  const file = new File(Array.from({ length: 65 }, () => chunk), 'large.png', png)
  const large = { ...item, file, width: 10000, height: 5000 }
  requests(records([{ ...first, items: [large] }]))
  expect((await readLibrary()).packs[0].items[0].file.size).toBe(file.size)
})

it('checks aggregate item and pack limits against existing entries', async () => {
  const hundred = Array.from({ length: 100 }, material)
  const twenty = Array.from({ length: 20 }, (_, i) => pack(`包 ${i}`))
  for (const [packs, message] of [
    [twenty, '20 个'],
    [[{ ...first, items: hundred }], '100 张'],
  ] as const) {
    const { store } = requests(records([...packs]))
    expect((await readLibrary()).packs).toHaveLength(packs.length)
    await expect(addPack('新包', [material()])).rejects.toThrow(message)
    expect(store.add).not.toHaveBeenCalled()
  }
})

it('refuses to overwrite damaged records, orphaned packs and invalid references', async () => {
  const item = material()
  const tooBig = new Blob([new Uint8Array(512 * 1024 + 1)], png)
  for (const rows of [
    [undefined],
    [first],
    records([], [local]),
    records([], [builtIn, builtIn]),
    records([first, { ...second, items: first.items }]),
    records([{ ...first, items: Array<LocalMaterial>(1) }]),
    ...[
      { id: builtIn },
      { width: NaN },
      { height: 0.5 },
      { file: new File([], 'empty.png') },
      { thumbnail: new Blob(['a'], { type: 'image/jpeg' }) },
      { thumbnail: tooBig },
    ].map((bad) => records([{ ...first, items: [{ ...item, ...bad }] }])),
  ]) {
    const { store } = requests(rows)
    await expect(readLibrary()).rejects.toThrow()
    await expect(setFavorite(builtIn, true)).rejects.toThrow()
    expect(store.put).not.toHaveBeenCalled()
  }
})

it('aborts a partial change on synchronous refusal and waits for commit on async failure', async () => {
  const { store, tx } = requests(records([first]))
  store.put.mockImplementation(() => {
    throw new DOMException('Denied', 'QuotaExceededError')
  })
  await expect(removePack(first.id)).rejects.toThrow('无法读写')
  expect(store.delete).toHaveBeenCalledOnce()
  expect(tx.abort).toHaveBeenCalledOnce()
  const pending = requests([], false)
  pending.store.put.mockImplementation(() => queueMicrotask(() => pending.tx.onabort?.()))
  await expect(setFavorite(builtIn, true)).rejects.toThrow('无法读写')
  expect(pending.db.close).toHaveBeenCalledOnce()
})

it('aborts and releases the connection when a transaction stalls', async () => {
  vi.useFakeTimers()
  const { db, tx } = requests([], false)
  const failure = expect(setFavorite(builtIn, true)).rejects.toThrow('超时')
  await vi.advanceTimersByTimeAsync(15000)
  await failure
  expect(tx.abort).toHaveBeenCalledOnce()
  expect(db.close).toHaveBeenCalledOnce()
})
