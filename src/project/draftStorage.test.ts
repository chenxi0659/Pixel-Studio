import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_ARCHIVE_BYTES } from './archive'
import { createAutosave } from './autosave'
import { type Draft, readDraft, removeDraft, writeDraft } from './draftStorage'

const draft: Draft = { version: 1, name: null, savedAt: 123, blob: new Blob(['project']) }

function mockDatabase(records: unknown[] = [], error: DOMException | null = null) {
  const request = { result: records, onsuccess: vi.fn() }
  const store = {
    getAll: vi.fn(() => request),
    put: vi.fn(() => request),
    delete: vi.fn(() => request),
  }
  const transaction = {
    error,
    objectStore: () => store,
    oncomplete: vi.fn(),
    onabort: vi.fn(),
    abort: vi.fn(),
  }
  const database = {
    close: vi.fn(),
    transaction: vi.fn(() => {
      queueMicrotask(() => {
        request.onsuccess()
        if (error) transaction.onabort()
        else transaction.oncomplete()
      })
      return transaction
    }),
  }
  const opening = { result: database, onsuccess: vi.fn(), onblocked: vi.fn() }
  const open = vi.fn(() => {
    queueMicrotask(() => opening.onsuccess())
    return opening
  })
  vi.stubGlobal('indexedDB', { open })
  return { open, opening, database, store, transaction }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('draft storage', () => {
  it('distinguishes an absent key from a stored undefined value', async () => {
    mockDatabase()
    expect(await readDraft()).toBeNull()
    mockDatabase([undefined])
    expect(await readDraft()).toBe('invalid')
  })

  it('reads and replaces only the current record without persisting extra fields', async () => {
    const named = { ...draft, name: '草稿.pixproj' }
    const { open, database, store } = mockDatabase([named])
    const read = await readDraft()
    expect(read).toEqual(named)
    expect(read).toMatchObject({ version: 1 })
    expect(open).toHaveBeenCalledWith('pixel-studio', 1)
    expect(store.getAll).toHaveBeenCalledWith('current', 1)
    const extended = { ...draft, version: 2 as const, extra: true }
    await writeDraft(extended)
    expect(store.put).toHaveBeenCalledWith({ ...draft, version: 2 }, 'current')
    expect(store.delete).not.toHaveBeenCalled()
    expect(database.close).toHaveBeenCalledTimes(2)
  })

  it('restores the exact V1 record when closing a recovered draft fails', async () => {
    const { store } = mockDatabase([draft])
    const session = createAutosave(vi.fn(), {
      project: { version: 2, width: 10, height: 10, layers: [] },
      savedAt: draft.savedAt,
    })
    expect(await session.clear('close')).toBe(true)
    expect(store.delete).toHaveBeenCalledWith('current')
    expect(await session.restoreAfterCloseFailure()).toBe(true)
    expect(store.put).toHaveBeenCalledExactlyOnceWith(draft, 'current')
  })

  it.each([
    { version: 3 },
    { name: '../private.pixproj' },
    { name: 123 },
    { savedAt: NaN },
    { savedAt: -1 },
    { savedAt: Number.MAX_SAFE_INTEGER },
    { blob: { size: 10 } },
    { blob: new Blob() },
    { blob: Object.defineProperty(new Blob(), 'size', { value: MAX_ARCHIVE_BYTES + 1 }) },
  ])('leaves invalid record %# in place until explicitly removed', async (fields) => {
    const { store } = mockDatabase([{ ...draft, ...fields }])
    expect(await readDraft()).toBe('invalid')
    expect(store.delete).not.toHaveBeenCalled()
    await removeDraft()
    expect(store.delete).toHaveBeenCalledWith('current')
  })

  it('rejects invalid writes before opening the database', async () => {
    const { open } = mockDatabase()
    await expect(writeDraft({ ...draft, blob: new Blob() })).rejects.toThrow('无效')
    expect(open).not.toHaveBeenCalled()
  })

  it('propagates commit errors even after request success and closes each connection', async () => {
    const quota = new DOMException('full', 'QuotaExceededError')
    const { database } = mockDatabase([], quota)
    await expect(writeDraft(draft)).rejects.toBe(quota)
    await expect(readDraft()).rejects.toBe(quota)
    await expect(removeDraft()).rejects.toBe(quota)
    expect(database.close).toHaveBeenCalledTimes(3)
  })

  it('closes a late connection after a blocked open without starting a write', async () => {
    const { opening, database } = mockDatabase()
    const writing = writeDraft(draft)
    opening.onblocked()
    await expect(writing).rejects.toThrow('占用')
    expect(database.close).toHaveBeenCalledOnce()
    expect(database.transaction).not.toHaveBeenCalled()
  })

  it('times out a silent open after 10 seconds and closes any late connection', async () => {
    vi.useFakeTimers()
    const { open, opening, database } = mockDatabase()
    open.mockReturnValueOnce(opening)
    const rejected = vi.fn()
    const pending = writeDraft(draft).catch(rejected)
    await vi.advanceTimersByTimeAsync(9999)
    expect(rejected).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(rejected).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('超时') }),
    )
    await pending
    expect(database.close).not.toHaveBeenCalled()
    opening.onsuccess()
    await vi.advanceTimersByTimeAsync(0)
    expect(database.close).toHaveBeenCalledOnce()
    expect(database.transaction).not.toHaveBeenCalled()
  })

  it('aborts a stalled transaction at 15 seconds, leaves saving and retries the next edit', async () => {
    vi.useFakeTimers()
    const { database, transaction, store } = mockDatabase()
    // Neither a commit nor an abort event arrives, even after abort() is requested.
    database.transaction.mockReturnValueOnce(transaction)
    const report = vi.fn()
    const session = createAutosave(report, null, {
      encodeDraft: async () => draft.blob,
      writeDraft,
      removeDraft,
    })
    const project = { version: 1 as const, width: 100, height: 100, layers: [] }
    session.update(project, null)
    session.flush()
    await vi.advanceTimersByTimeAsync(14999)
    expect(store.put).toHaveBeenCalledOnce()
    expect(report).toHaveBeenLastCalledWith({ kind: 'saving' })
    expect(transaction.abort).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(transaction.abort).toHaveBeenCalledOnce()
    expect(database.close).toHaveBeenCalledOnce()
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'error' }))
    expect(await session.settled()).toBe(false)
    session.update({ ...project, width: 120 }, null)
    session.flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(await session.settled()).toBe(true)
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'saved' }))
    expect(store.put).toHaveBeenCalledTimes(2)
    expect(database.close).toHaveBeenCalledTimes(2)
  })
})
