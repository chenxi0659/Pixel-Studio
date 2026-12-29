import type { Page } from '@playwright/test'
import type { Draft } from '../src/project/draftStorage'

type RecordBytes = Omit<Draft, 'blob'> & { blob: number[] }

/** Seed legacy bytes directly, independently of the application's current draft writer. */
export function snapshot(page: Page, action: 'read' | 'corrupt' | RecordBytes = 'read') {
  return page.evaluate(async (action) => {
    const record = await new Promise<Draft | undefined>((resolve, reject) => {
      const open = indexedDB.open('pixel-studio')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const database = open.result
        const mode = action === 'read' ? 'readonly' : 'readwrite'
        const transaction = database.transaction('drafts', mode)
        database.close()
        const store = transaction.objectStore('drafts')
        if (typeof action === 'object') {
          store.put({ ...action, blob: new Blob([Uint8Array.from(action.blob)]) }, 'current')
        }
        const read = store.get('current') as IDBRequest<Draft | undefined>
        read.onsuccess = () => {
          if (action === 'corrupt' && read.result) {
            read.result.blob = new Blob(['broken archive'])
            store.put(read.result, 'current')
          }
        }
        transaction.onabort = () => reject(transaction.error)
        transaction.oncomplete = () => resolve(read.result)
      }
    })
    if (!record) return null
    return { ...record, blob: Array.from(new Uint8Array(await record.blob.arrayBuffer())) }
  }, action)
}
