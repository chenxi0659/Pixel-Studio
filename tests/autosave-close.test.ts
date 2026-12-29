import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DraftStatus, Project } from '../src/model'
import { createAutosave } from '../src/project/autosave'
import * as storage from '../src/project/draftStorage'

const project: Project = { version: 2, width: 320, height: 240, layers: [] }
const original: storage.Draft = {
  version: 1,
  name: '旧稿.pixproj',
  savedAt: 12,
  blob: new Blob(['v1']),
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function session(recovered = true) {
  const read = vi.spyOn(storage, 'readDraft')
  const report = vi.fn<(status: DraftStatus) => void>()
  const io = {
    encodeDraft: vi.fn(async () => new Blob(['v2'])),
    writeDraft: vi.fn<typeof storage.writeDraft>().mockResolvedValue(undefined),
    removeDraft: vi.fn<typeof storage.removeDraft>().mockResolvedValue(undefined),
  }
  const file = { write: vi.fn(async () => {}), saved: vi.fn(), conflict: vi.fn() }
  const initial = recovered ? { project, savedAt: original.savedAt } : null
  return { ...createAutosave(report, initial, io, file), ...io, read, report, file }
}

it('does not delete on a failed backup read or rewrite the recovered V1 record on resume', async () => {
  const s = session()
  s.read.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(false)
  s.resume()
  s.update(project, original.name)
  s.cancel()
  s.update(project, original.name)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.read).toHaveBeenCalledOnce()
  expect(s.removeDraft).not.toHaveBeenCalled()
  expect(s.encodeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0].kind).toBe('error')
  s.update({ ...project, width: 321 }, original.name)
  await vi.advanceTimersByTimeAsync(1500)
  expect(s.writeDraft).toHaveBeenCalledOnce()
  expect(s.report.mock.lastCall?.[0].kind).toBe('saved')
})

it.each([
  [{ ...original, blob: new Blob(['v1']) }, 'saved'],
  [{ ...original, savedAt: 13 }, 'error'],
  [{ ...original, blob: new Blob(['v2']) }, 'error'],
  ['invalid', 'error'],
] as const)('leaves a surviving record untouched (%#)', async (found, status) => {
  const s = session()
  s.read.mockResolvedValueOnce(original).mockResolvedValueOnce(found)
  s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(false)
  s.resume()
  s.update(project, original.name)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.read).toHaveBeenCalledTimes(2)
  expect(s.writeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0].kind).toBe(status)
})

it.each([true, false])('rechecks rollback timeout (committed=%s)', async (committed) => {
  const s = session()
  s.read.mockResolvedValueOnce(original).mockResolvedValueOnce(committed ? original : null)
  s.writeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(true)
  expect(await s.restoreAfterCloseFailure()).toBe(committed)
  s.resume()
  s.update(project, original.name)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).toHaveBeenCalledExactlyOnceWith(original)
  expect(s.encodeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0].kind).toBe(committed ? 'saved' : 'error')
})

it('waits for rollback and reports failure if a missing record cannot be restored', async () => {
  const s = session()
  s.read.mockResolvedValueOnce(original).mockResolvedValueOnce(null)
  s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  let fail!: () => void
  s.writeDraft.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        fail = () => reject(new DOMException('full', 'QuotaExceededError'))
      }),
  )
  await s.pause()
  const finished = vi.fn()
  const closing = s.clear('close').then(finished)
  await vi.advanceTimersByTimeAsync(0)
  expect(s.writeDraft).toHaveBeenCalledExactlyOnceWith(original)
  expect(finished).not.toHaveBeenCalled()
  fail()
  await closing
  expect(finished).toHaveBeenCalledExactlyOnceWith(false)
  s.resume()
  s.update(project, original.name)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.encodeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0]).toEqual({
    kind: 'error',
    message: expect.stringContaining('手动保存'),
  })
})

it('does not resume a pending dual write over a record it could not recheck', async () => {
  const s = session(false)
  s.update(project, original.name, 'target')
  await vi.advanceTimersByTimeAsync(1500)
  const edit = { ...project, width: 321 }
  s.update(edit, original.name, 'target')
  s.read
    .mockResolvedValueOnce(s.writeDraft.mock.calls[0][0])
    .mockRejectedValueOnce(Error('offline'))
  s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(false)
  s.resume()
  s.update(edit, original.name, 'target')
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.report.mock.lastCall?.[0].kind).toBe('error')
  expect(s.writeDraft).toHaveBeenCalledOnce()
  expect(s.file.write).toHaveBeenCalledOnce()
  s.update(null, original.name)
  expect(s.report.mock.lastCall?.[0].kind).not.toBe('project')
})

it('keeps the V1 backup across an inconclusive delete and a failed exit on retry', async () => {
  const s = session()
  s.read
    .mockResolvedValueOnce(original)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(null) // The first deletion had actually committed.
  s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(false)
  s.resume()
  s.update(project, original.name)
  expect(s.report.mock.lastCall?.[0].kind).toBe('error')
  expect(s.writeDraft).not.toHaveBeenCalled()

  await s.pause()
  expect(await s.clear('close')).toBe(true)
  expect(await s.restoreAfterCloseFailure()).toBe(true)
  s.resume()
  s.update(project, original.name)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).toHaveBeenCalledExactlyOnceWith(original)
  expect(await s.writeDraft.mock.calls[0][0].blob.text()).toBe('v1')
  expect(s.encodeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0]).toEqual({ kind: 'saved', savedAt: original.savedAt })
})

it('retires an unverified backup when a replacement document explicitly discards the old draft', async () => {
  const s = session()
  s.read
    .mockResolvedValueOnce(original)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValue(null)
  s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(false)
  s.resume()
  s.update(project, original.name)

  await s.pause()
  expect(await s.clear('discard')).toBe(true)
  s.resume()
  s.update(null, '新文档.pixproj')
  await s.pause()
  expect(await s.clear('close')).toBe(true)
  expect(await s.restoreAfterCloseFailure()).toBe(true)
  s.resume()
  s.update(null, '新文档.pixproj')
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0].kind).toBe('idle')
})

it('retains the original record after a failed rollback and another offline read', async () => {
  const s = session()
  s.read
    .mockResolvedValueOnce(original)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValue(null)
  s.writeDraft.mockRejectedValueOnce(Error('storage full'))
  for (const outcome of ['rollback failed', 'read failed', 'restored']) {
    await s.pause()
    const cleared = await s.clear('close')
    expect(cleared).toBe(outcome !== 'read failed')
    if (cleared) expect(await s.restoreAfterCloseFailure()).toBe(outcome === 'restored')
    s.resume()
    s.update(project, original.name)
    await vi.advanceTimersByTimeAsync(2000)
    expect(s.report.mock.lastCall?.[0].kind).toBe(outcome === 'restored' ? 'saved' : 'error')
  }
  expect(s.removeDraft).toHaveBeenCalledOnce()
  expect(s.writeDraft.mock.calls).toEqual([[original], [original]])
  expect(s.encodeDraft).not.toHaveBeenCalled()
})

it('retires the unverified backup once a newer edit has committed', async () => {
  const s = session()
  s.read
    .mockResolvedValueOnce(original)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValue(null)
  s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  await s.pause()
  expect(await s.clear('close')).toBe(false)
  s.resume()
  s.update({ ...project, width: 321 }, original.name)
  await vi.advanceTimersByTimeAsync(2000)
  await s.pause()
  expect(await s.clear('close')).toBe(true)
  expect(await s.restoreAfterCloseFailure()).toBe(true)
  expect(s.writeDraft).toHaveBeenCalledOnce()
  expect(s.writeDraft.mock.calls[0][0].version).toBe(2)
})

it('serializes a new dual write after a late undo cleanup timeout without reporting a stale error', async () => {
  const s = session(false)
  s.update(project, original.name)
  await vi.advanceTimersByTimeAsync(1500)
  let expire!: () => void
  s.removeDraft.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        expire = () => reject(new storage.DraftTransactionTimeout())
      }),
  )
  s.update(null, original.name)
  await vi.advanceTimersByTimeAsync(1500)
  expect(s.removeDraft).toHaveBeenCalledOnce()
  const edit = { ...project, width: 322 }
  s.update(edit, original.name, 'target')
  await vi.advanceTimersByTimeAsync(1500)
  expect(s.writeDraft).toHaveBeenCalledOnce()
  expect(s.file.write).not.toHaveBeenCalled()
  expire()
  expect(await s.settled()).toBe(true)
  expect(s.report).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }))
  expect(s.writeDraft).toHaveBeenCalledTimes(2)
  expect(s.file.saved).toHaveBeenCalledExactlyOnceWith(edit)
})
