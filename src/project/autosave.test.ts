import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Project } from '../model'
import { createAutosave } from './autosave'
import * as storage from './draftStorage'

const project = (width: number): Project => ({ version: 1, width, height: 10, layers: [] })
const packed = new Blob(['project'])
function harness(recovered: Project | null = null) {
  const report = vi.fn()
  const io = {
    encodeDraft: vi.fn<(project: Project, signal: AbortSignal) => Promise<Blob>>(
      async () => packed,
    ),
    writeDraft: vi.fn(async () => {}),
    removeDraft: vi.fn(async () => {}),
  }
  const original = recovered && { project: recovered, savedAt: 1 }
  return { ...io, report, ...createAutosave(report, original, io) }
}

function dual() {
  const draft = vi.fn<(draft: storage.Draft) => Promise<void>>().mockResolvedValue(undefined)
  const remove = vi.fn(async () => {})
  const write = vi
    .fn<(bytes: Uint8Array, token: string) => Promise<void>>()
    .mockResolvedValue(undefined)
  const saved = vi.fn<(project: Project) => void>()
  const conflict = vi.fn<(token: string) => void>()
  const report = vi.fn()
  const encodeDraft = vi.fn<(project: Project) => Promise<Blob>>().mockResolvedValue(packed)
  const session = createAutosave(
    report,
    null,
    { encodeDraft, writeDraft: draft, removeDraft: remove },
    { write, saved, conflict },
  )
  return { ...session, draft, remove, write, saved, conflict, report, encodeDraft }
}

it('commits the same bytes to recovery before writing and retains them at the new save point', async () => {
  const s = dual()
  const edit = project(2)
  s.saved.mockImplementationOnce(() => s.update(null, 'A', 'target'))
  s.update(edit, 'A', 'target')
  await vi.advanceTimersByTimeAsync(4000)
  expect(s.draft).toHaveBeenCalledOnce()
  const bytes = new Uint8Array(await s.draft.mock.calls[0][0].blob.arrayBuffer())
  expect(s.write).toHaveBeenCalledExactlyOnceWith(bytes, 'target')
  expect(s.saved.mock.calls[0][0]).toBe(edit)
  expect(s.remove).not.toHaveBeenCalled()
  expect(s.report).toHaveBeenLastCalledWith({ kind: 'project', savedAt: expect.any(Number) })
  await s.clear('discard')
  expect(s.remove).toHaveBeenCalledOnce()
})

it('moves the save point even if undo returned to the old one during native IO', async () => {
  const s = dual()
  const original = project(1)
  const edit = project(2)
  let release!: () => void
  s.write.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      }),
  )
  s.saved.mockImplementation((written) => s.update(written === edit ? original : null, 'A', 'a'))
  s.update(edit, 'A', 'a')
  await vi.advanceTimersByTimeAsync(1500)
  s.update(null, 'A', 'a')
  await vi.advanceTimersByTimeAsync(2000)
  release()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.saved.mock.calls.flat()).toEqual([edit, original])
  expect(s.remove).not.toHaveBeenCalled()
  expect(s.draft).toHaveBeenCalledTimes(2)
})

it('cancels a project write still waiting for local recovery on target or mode change', async () => {
  const s = dual()
  let commit!: () => void
  s.draft.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        commit = resolve
      }),
  )
  s.update(project(2), 'A', 'a')
  await vi.advanceTimersByTimeAsync(1500)
  s.cancel()
  commit()
  await s.settled()
  expect(s.write).not.toHaveBeenCalled()
  expect(s.saved).not.toHaveBeenCalled()
  expect(s.remove).not.toHaveBeenCalled()
  expect(s.conflict).not.toHaveBeenCalled()
})

it('blocks file operations only on dispatched native writes and drops queued writes', async () => {
  const s = dual()
  let release!: () => void
  s.write.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      }),
  )
  const edit = project(2)
  s.update(edit, 'A', 'a')
  await vi.advanceTimersByTimeAsync(1500)
  s.update(project(3), 'A', 'a')
  await vi.advanceTimersByTimeAsync(1500)
  const proceed = vi.fn()
  const drain = s.pause().then(proceed)
  await vi.advanceTimersByTimeAsync(0)
  expect(proceed).not.toHaveBeenCalled()
  release()
  await drain
  expect(s.saved).toHaveBeenCalledExactlyOnceWith(edit)
  expect(s.write).toHaveBeenCalledOnce()
  s.resume()
  s.update(project(4), 'B', 'b')
  await vi.advanceTimersByTimeAsync(1500)
  expect(s.write).toHaveBeenLastCalledWith(expect.any(Uint8Array), 'b')
})

it('stops before native IO on a draft failure and keeps the draft on a native failure', async () => {
  const s = dual()
  s.draft.mockRejectedValueOnce(Error('quota'))
  s.update(project(2), 'A', 'a')
  s.flush()
  expect(await s.settled()).toBe(false)
  expect(s.write).not.toHaveBeenCalled()
  s.write.mockRejectedValueOnce(Error('busy'))
  s.flush()
  expect(await s.settled()).toBe(false)
  expect(s.write).toHaveBeenCalledOnce()
  expect(s.saved).not.toHaveBeenCalled()
  expect(s.remove).not.toHaveBeenCalled()
  expect(s.report).toHaveBeenLastCalledWith({
    kind: 'error',
    message: expect.stringContaining('项目写入失败'),
  })
})

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('terminates a silent worker and saves the next edit without deleting the previous draft', async () => {
  const terminate = vi.fn()
  const write = vi.spyOn(storage, 'writeDraft').mockResolvedValue(undefined)
  const remove = vi.spyOn(storage, 'removeDraft').mockResolvedValue(undefined)
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
      onmessage!: (event: { data: Blob }) => void
      postMessage(snapshot: { project: Project }) {
        if (snapshot.project.width === 3) this.onmessage({ data: packed })
      }
    },
  )
  const report = vi.fn()
  const session = createAutosave(report, { project: project(1), savedAt: 1 })
  session.update(project(2), null)
  session.flush()
  await vi.advanceTimersByTimeAsync(60000)
  expect(await session.settled()).toBe(false)
  expect(terminate).toHaveBeenCalledOnce()
  expect(write).not.toHaveBeenCalled()
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'error' }))
  session.update(project(3), null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(await session.settled()).toBe(true)
  expect(write).toHaveBeenCalledOnce()
  expect(remove).not.toHaveBeenCalled()
  expect(terminate).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('coalesces edits, ignores unchanged documents and bounds continuous input', async () => {
  const session = harness()
  for (let width = 1; width <= 10; width++) {
    session.update(project(width), '工作.pixproj')
    expect(session.encodeDraft).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
  }
  expect(session.encodeDraft).toHaveBeenCalledExactlyOnceWith(project(10), expect.any(AbortSignal))
  expect(session.writeDraft).toHaveBeenCalledWith({
    version: 2,
    name: '工作.pixproj',
    savedAt: Date.now(),
    blob: packed,
  })
  const latest = project(12)
  session.update(latest, null)
  await vi.advanceTimersByTimeAsync(1000)
  session.update(latest, null)
  await vi.advanceTimersByTimeAsync(500)
  expect(session.writeDraft).toHaveBeenCalledTimes(2)
})

it('keeps the ten-second draft deadline while undo and redo change file eligibility', async () => {
  const session = dual()
  const plain = project(2)
  const styled = project(3)
  for (let second = 0; second < 10; second++) {
    if (second % 2) session.update(styled, 'A')
    else session.update(plain, 'A', 'target')
    expect(session.draft).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
  }
  expect(session.draft).toHaveBeenCalledOnce()
  expect(session.encodeDraft.mock.calls[0][0]).toBe(styled)
  expect(session.write).not.toHaveBeenCalled()
  session.update(plain, 'A', 'target')
  await vi.advanceTimersByTimeAsync(1500)
  expect(session.draft).toHaveBeenCalledTimes(2)
  expect(session.write).toHaveBeenCalledExactlyOnceWith(expect.any(Uint8Array), 'target')
  expect(session.saved).toHaveBeenCalledExactlyOnceWith(plain)
})

it('runs one encoder at a time and takes the newest pending revision when free', async () => {
  const session = harness()
  let release!: () => void
  session.encodeDraft.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve(packed)
      }),
  )
  session.update(project(1), null)
  session.flush()
  await vi.advanceTimersByTimeAsync(0)
  session.update(project(2), null)
  await vi.advanceTimersByTimeAsync(3000)
  session.update(project(3), null)
  expect(session.encodeDraft).toHaveBeenCalledOnce()
  release()
  await session.settled()
  expect(session.encodeDraft.mock.calls.map(([snapshot]) => snapshot.width)).toEqual([1, 3])
  expect(session.writeDraft).toHaveBeenCalledOnce()
  expect(session.report.mock.calls.filter(([status]) => status.kind === 'saved')).toHaveLength(1)
})

it('invalidates delayed encoding and queued followups on document replacement', async () => {
  const session = harness()
  let release!: () => void
  session.encodeDraft.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve(packed)
      }),
  )
  session.update(project(1), null)
  await vi.advanceTimersByTimeAsync(1500)
  session.update(project(2), null)
  await vi.advanceTimersByTimeAsync(1500)
  session.update(null, null)
  expect(session.encodeDraft.mock.calls[0][1].aborted).toBe(true)
  release()
  await session.settled()
  expect(session.writeDraft).not.toHaveBeenCalled()
  expect(session.report).toHaveBeenLastCalledWith({ kind: 'idle' })
})

it('finishes a started transaction before deleting and saving the next document', async () => {
  const session = harness()
  let commit!: () => void
  session.writeDraft.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        commit = resolve
      }),
  )
  session.update(project(1), null)
  await vi.advanceTimersByTimeAsync(1500)
  const cleared = session.clear()
  session.update(project(2), null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(session.removeDraft).not.toHaveBeenCalled()
  commit()
  expect(await cleared).toBe(true)
  await session.settled()
  expect(session.removeDraft).toHaveBeenCalledOnce()
  expect(session.writeDraft).toHaveBeenCalledTimes(2)
  expect(session.removeDraft.mock.invocationCallOrder[0]).toBeLessThan(
    session.writeDraft.mock.invocationCallOrder[1],
  )
})

it('retains a recovered draft through write and deletion failures and allows retry', async () => {
  const original = project(1)
  const session = harness(original)
  session.update(original, null)
  await vi.advanceTimersByTimeAsync(2000)
  expect(session.writeDraft).not.toHaveBeenCalled()
  session.writeDraft.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  session.update(project(2), null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(session.report).toHaveBeenLastCalledWith({
    kind: 'error',
    message: expect.stringContaining('空间不足'),
  })
  expect(session.removeDraft).not.toHaveBeenCalled()
  session.removeDraft.mockRejectedValueOnce(Error('unavailable'))
  expect(await session.clear()).toBe(false)
  expect(await session.clear()).toBe(true)
  expect(session.removeDraft).toHaveBeenCalledTimes(2)
})

it('retries the same failed revision on the next flush without duplicating writes', async () => {
  const session = harness(project(1))
  session.writeDraft.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  const latest = project(2)
  session.update(latest, null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(await session.settled()).toBe(false)
  session.flush()
  session.flush()
  expect(await session.settled()).toBe(true)
  session.flush()
  await session.settled()
  expect(session.writeDraft).toHaveBeenCalledTimes(2)
  expect(session.removeDraft).not.toHaveBeenCalled()
  expect(session.report).toHaveBeenLastCalledWith({ kind: 'saved', savedAt: Date.now() })
})

it('keeps the last committed draft when a quick redo fails to save', async () => {
  const changed = project(12)
  const session = harness()
  session.update(changed, null)
  await vi.advanceTimersByTimeAsync(1500)
  session.update(null, null)
  await vi.advanceTimersByTimeAsync(1000)
  session.writeDraft.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  session.update(changed, null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(await session.settled()).toBe(false)
  expect(session.removeDraft).not.toHaveBeenCalled()
  session.update(null, null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(session.removeDraft).toHaveBeenCalledOnce()
})

it('skips a queued save-point cleanup if redo wins before the pending write aborts', async () => {
  const original = project(200)
  const session = harness(original)
  let abort!: () => void
  session.writeDraft
    .mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          abort = () => reject(Error('aborted'))
        }),
    )
    .mockRejectedValueOnce(Error('full'))
  session.update(project(300), null)
  await vi.advanceTimersByTimeAsync(1500)
  session.update(null, null)
  await vi.advanceTimersByTimeAsync(1500)
  session.update(original, null)
  await vi.advanceTimersByTimeAsync(1500)
  abort()
  expect(await session.settled()).toBe(false)
  expect(session.writeDraft).toHaveBeenCalledTimes(2)
  expect(session.removeDraft).not.toHaveBeenCalled()
})

it('cleans up even when the first write timed out with an uncertain commit', async () => {
  const session = harness()
  session.writeDraft.mockRejectedValueOnce(Error('timeout'))
  session.update(project(300), null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(await session.clear()).toBe(true)
  expect(session.removeDraft).toHaveBeenCalledOnce()
})

it('restores the last saved blob on destroy failure even when a new encode fails', async () => {
  const draft: storage.Draft = { version: 1, name: null, savedAt: 1, blob: packed }
  vi.spyOn(storage, 'readDraft').mockResolvedValue(draft)
  const session = harness(project(100))
  expect(await session.clear('close')).toBe(true)
  expect(session.removeDraft).toHaveBeenCalledOnce()
  expect(await session.restoreAfterCloseFailure()).toBe(true)
  session.encodeDraft.mockRejectedValueOnce(Error('encode failed'))
  session.update(project(200), null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(await session.settled()).toBe(false)
  expect(session.writeDraft).toHaveBeenCalledExactlyOnceWith(draft)
})

it('does not retry a failed encode after returning to the save point', async () => {
  const session = harness(project(1))
  session.encodeDraft.mockRejectedValueOnce(Error('worker unavailable'))
  session.update(project(2), null)
  await vi.advanceTimersByTimeAsync(1500)
  expect(await session.settled()).toBe(false)
  session.update(null, null)
  session.flush()
  await session.settled()
  expect(session.removeDraft).toHaveBeenCalledOnce()
  expect(session.encodeDraft).toHaveBeenCalledOnce()
  expect(session.writeDraft).not.toHaveBeenCalled()
})
