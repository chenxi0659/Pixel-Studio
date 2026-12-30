import { validAssetMime, validAssetName } from '../assets/fileInfo'

export interface LocalMaterial {
  id: string
  file: File
  thumbnail: Blob
  width: number
  height: number
}

export interface MaterialPack {
  id: string
  name: string
  items: LocalMaterial[]
}

export interface LibraryState {
  packs: MaterialPack[]
  favorites: string[]
}

const storeName = 'library'
const maxPacks = 20
const maxItems = 100
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
class LibraryError extends Error {}

function packName(value: string) {
  const name = value.trim().replace(/\s+/gu, ' ')
  if (
    name.length > 64 ||
    Array.from(name).length > 32 ||
    !/[\p{L}\p{N}\p{P}\p{S}]/u.test(name) ||
    /[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u.test(value)
  )
    throw new LibraryError('素材包名称须为 1–32 个可见字符，不能含控制字符')
  return name
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function checkMaterial(item: unknown): asserts item is LocalMaterial {
  if (!isRecord(item) || Object.keys(item).length !== 5) throw new LibraryError('素材数据无效')
  const { id, file, thumbnail, width, height } = item
  if (
    typeof id !== 'string' ||
    !id.startsWith('custom-') ||
    !uuid.test(id.slice(7)) ||
    !(file instanceof File) ||
    !file.size ||
    !validAssetName(file.name) ||
    !validAssetMime(file.type) ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > 48e6
  )
    throw new LibraryError('素材标识、原图或尺寸无效')
  if (
    !(thumbnail instanceof Blob) ||
    thumbnail.type !== 'image/png' ||
    !thumbnail.size ||
    thumbnail.size > 512 * 1024
  )
    throw new LibraryError('素材缩略图须为不超过 512 KiB 的 PNG')
}

function checkPacks(packs: unknown[]): asserts packs is MaterialPack[] {
  if (packs.length > maxPacks) throw new LibraryError('本机最多保存 20 个素材包')
  const names = new Set<string>()
  const ids = new Set<string>()
  const materials = new Set<string>()
  let bytes = 0
  for (const pack of packs) {
    if (
      !isRecord(pack) ||
      Object.keys(pack).length !== 3 ||
      typeof pack.id !== 'string' ||
      !uuid.test(pack.id) ||
      ids.has(pack.id) ||
      typeof pack.name !== 'string' ||
      packName(pack.name) !== pack.name ||
      !Array.isArray(pack.items) ||
      !pack.items.length
    )
      throw new LibraryError('素材包数据无效或为空')
    if (names.has(pack.name)) throw new LibraryError('已有同名素材包，请更换名称')
    names.add(pack.name)
    ids.add(pack.id)
    if (materials.size + pack.items.length > maxItems)
      throw new LibraryError('本机素材包合计最多保存 100 张图片')
    for (const item of pack.items) {
      checkMaterial(item)
      if (materials.has(item.id)) throw new LibraryError('素材标识重复')
      materials.add(item.id)
      bytes += item.file.size
      if (bytes > 64 * 1024 * 1024) throw new LibraryError('本机素材原图合计不能超过 64 MiB')
    }
  }
}

function checkFavorite(id: unknown, packs: MaterialPack[]): asserts id is string {
  if (typeof id !== 'string' || id.length > 128 || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id))
    throw new LibraryError('收藏的素材标识无效')
  if (id.startsWith('custom-') && !packs.some((p) => p.items.some((item) => item.id === id)))
    throw new LibraryError('本机素材已不存在，请重新打开素材库')
}

// One small index preserves pack order. Each pack owns a separate record so a
// favorite edit never rewrites the files, and removal releases only that pack.
function decode(records: unknown[]): LibraryState {
  if (!records.length) return { packs: [], favorites: [] }
  const error = new LibraryError('本机素材库记录损坏，已停止读写')
  const entries = new Map<string, Record<string, unknown>>()
  for (const record of records) {
    if (!isRecord(record) || typeof record.id !== 'string' || entries.has(record.id)) throw error
    entries.set(record.id, record)
  }
  const index = entries.get('index')
  if (
    !index ||
    Object.keys(index).length !== 3 ||
    !Array.isArray(index.packs) ||
    index.packs.length !== entries.size - 1 ||
    !Array.isArray(index.favorites)
  )
    throw error
  const packs = index.packs.map((id) => entries.get(id))
  checkPacks(packs)
  const favorites: string[] = []
  for (const id of index.favorites) {
    checkFavorite(id, packs)
    favorites.push(id)
  }
  if (new Set(favorites).size !== favorites.length) throw error
  return { packs, favorites }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('pixel-studio-library', 1)
    const timer = setTimeout(() => abandon('打开本机素材库超时'), 10000)
    function abandon(message: string) {
      clearTimeout(timer)
      open.onupgradeneeded = () => open.transaction?.abort()
      open.onsuccess = () => open.result.close()
      reject(new LibraryError(message))
    }
    open.onblocked = () => abandon('本机素材库被占用，请关闭其他窗口后重试')
    open.onerror = () => abandon('无法打开本机素材库，请检查存储权限和可用空间')
    open.onupgradeneeded = () => {
      try {
        open.result.createObjectStore(storeName, { keyPath: 'id' })
      } catch {
        open.transaction?.abort()
        abandon('无法初始化本机素材库')
      }
    }
    open.onsuccess = () => {
      clearTimeout(timer)
      const db = open.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

type Change = (state: LibraryState, store: IDBObjectStore) => boolean

async function transact(change?: Change): Promise<LibraryState> {
  let db: IDBDatabase | undefined
  try {
    db = await openDatabase()
    const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly', {
      durability: 'strict',
    })
    const store = tx.objectStore(storeName)
    if (store.keyPath !== 'id') throw new LibraryError('本机素材库格式无效')
    const read = store.getAll(undefined, maxPacks + 2)
    return await new Promise<LibraryState>((resolve, reject) => {
      let state: LibraryState
      const timer = setTimeout(() => {
        fail(new LibraryError('本机素材库操作超时，请重新打开核对结果'))
      }, 15000)
      function fail(error: unknown) {
        clearTimeout(timer)
        try {
          tx.abort()
        } catch {
          // A completed transaction may still have its completion event queued.
        }
        reject(error)
      }
      tx.onerror = () => fail(tx.error)
      tx.onabort = () => {
        clearTimeout(timer)
        reject(tx.error)
      }
      tx.oncomplete = () => {
        clearTimeout(timer)
        resolve(state)
      }
      // Read and enqueue all writes synchronously in this same transaction.
      read.onsuccess = () => {
        try {
          state = decode(read.result)
          if (change?.(state, store))
            store.put({
              id: 'index',
              packs: state.packs.map((p) => p.id),
              favorites: state.favorites,
            })
        } catch (error) {
          fail(error)
        }
      }
    })
  } catch (error) {
    if (error instanceof LibraryError) throw error
    throw Error('无法读写本机素材库，请检查存储权限和可用空间')
  } finally {
    db?.close()
  }
}

export function readLibrary(): Promise<LibraryState> {
  return transact()
}

export function setFavorite(id: string, on: boolean): Promise<LibraryState> {
  return transact((state) => {
    checkFavorite(id, state.packs)
    if (state.favorites.includes(id) === on) return false
    if (on) state.favorites.push(id)
    else state.favorites = state.favorites.filter((key) => key !== id)
    return true
  })
}

/** The caller confirms usage rights and validates image contents before importing. */
export async function addPack(name: string, items: LocalMaterial[]): Promise<LibraryState> {
  const pack = { id: crypto.randomUUID(), name: packName(name), items }
  checkPacks([pack])
  pack.items = items.map((item) => ({ ...item }))
  return transact((state, store) => {
    state.packs.push(pack)
    checkPacks(state.packs)
    store.add(pack)
    return true
  })
}

export function removePack(id: string): Promise<LibraryState> {
  return transact((state, store) => {
    const pack = state.packs.find((p) => p.id === id)
    if (!pack) throw new LibraryError('素材包已不存在，请重新打开素材库')
    const removed = new Set(pack.items.map((item) => item.id))
    state.favorites = state.favorites.filter((key) => !removed.has(key))
    state.packs = state.packs.filter((p) => p !== pack)
    store.delete(id)
    return true
  })
}
