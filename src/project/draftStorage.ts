import { MAX_ARCHIVE_BYTES } from './archive'

export interface Draft {
  /** Storage record version; the embedded project archive has its own format version. */
  version: 1 | 2
  name: string | null
  savedAt: number
  blob: Blob
}

const storeName = 'drafts'
const draftKey = 'current'
export const CURRENT_DRAFT_VERSION = 2 as const

/** A timeout can race an already completed transaction whose event has not been delivered. */
export class DraftTransactionTimeout extends Error {}

function parseDraft(value: unknown): Draft | 'invalid' {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'invalid'
  const { version, name, savedAt, blob } = value as Partial<Draft>
  if (
    (version !== 1 && version !== CURRENT_DRAFT_VERSION) ||
    (name !== null &&
      (typeof name !== 'string' ||
        name.length > 1024 ||
        !name.trim() ||
        name.includes('\0') ||
        /[\\/]/.test(name))) ||
    typeof savedAt !== 'number' ||
    savedAt < 0 ||
    new Date(savedAt).getTime() !== savedAt ||
    !(blob instanceof Blob) ||
    blob.size === 0 ||
    blob.size > MAX_ARCHIVE_BYTES
  )
    return 'invalid'
  return { version, name, savedAt, blob }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) throw new Error('本地草稿存储不可用')
    const request = indexedDB.open('pixel-studio', 1)
    const timeout = setTimeout(() => abandon(new Error('打开本地草稿库超时')), 10000)
    function abandon(error: Error) {
      clearTimeout(timeout)
      request.onupgradeneeded = () => request.transaction?.abort()
      request.onsuccess = () => request.result.close()
      reject(error)
    }
    request.onupgradeneeded = () => {
      try {
        request.result.createObjectStore(storeName)
      } catch (error) {
        request.transaction?.abort()
        abandon(error instanceof Error ? error : new Error('无法初始化草稿库'))
      }
    }
    request.onerror = () => {
      clearTimeout(timeout)
      reject(request.error ?? new Error('无法打开本地草稿库'))
    }
    request.onsuccess = () => {
      clearTimeout(timeout)
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
    request.onblocked = () => abandon(new Error('本地草稿库被占用，请关闭其他窗口后重试'))
  })
}

async function transact<Result>(
  mode: 'readonly' | 'readwrite',
  operation: (store: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  const database = await openDatabase()
  try {
    const transaction = database.transaction(storeName, mode, { durability: 'strict' })
    const request = operation(transaction.objectStore(storeName))
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        try {
          transaction.abort()
        } catch {
          // A finished transaction may have its completion event queued.
        }
        reject(new DraftTransactionTimeout('本地草稿事务超时'))
      }, 15000)
      transaction.oncomplete = () => {
        clearTimeout(timeout)
        resolve()
      }
      transaction.onabort = () => {
        clearTimeout(timeout)
        reject(transaction.error ?? request.error ?? new Error('本地草稿事务已中止'))
      }
    })
    if (request.error) throw request.error
    return request.result
  } finally {
    database.close()
  }
}

export async function readDraft(): Promise<Draft | 'invalid' | null> {
  const records: unknown[] = await transact('readonly', (store) => store.getAll(draftKey, 1))
  return records.length === 0 ? null : parseDraft(records[0])
}

export async function writeDraft(draft: Draft): Promise<void> {
  const record = parseDraft(draft)
  if (record === 'invalid') throw new Error('本地草稿数据无效')
  // A failed window close must restore the previous record, including its storage version.
  await transact('readwrite', (store) => store.put(record, draftKey))
}

export async function removeDraft(): Promise<void> {
  await transact('readwrite', (store) => store.delete(draftKey))
}
