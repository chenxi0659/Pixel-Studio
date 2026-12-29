import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { draftProject, useEditor } from '../src/core/store'
import type { DraftStatus, Project } from '../src/model'
import { ProjectConflictError } from '../src/native/project'
import { encodeProject, prepareProject } from '../src/project'
import { encodeArchive } from '../src/project/archive'
import { createAutosave } from '../src/project/autosave'
import * as storage from '../src/project/draftStorage'

const editor = useEditor.getState
const board = (width: number): Project => ({ version: 2, width, height: 240, layers: [] })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function session(recovered: Project | null = null) {
  editor().loadProject(recovered ?? board(320), recovered ? 'draft' : 'file')
  let target = recovered ? undefined : 'a'
  const report = vi.fn<(status: DraftStatus) => void>()
  const io = {
    encodeDraft: async (project: Project) => new Blob([await encodeProject(project)]),
    writeDraft: vi.fn<(draft: storage.Draft) => Promise<void>>().mockResolvedValue(undefined),
    removeDraft: vi.fn(async () => {}),
  }
  const write = vi
    .fn<(bytes: Uint8Array, token: string) => Promise<void>>()
    .mockResolvedValue(undefined)
  const original = recovered && { project: recovered, savedAt: 12 }
  const queue = createAutosave(report, original, io, {
    write,
    saved: editor().markSaved,
    conflict(token) {
      if (token !== target) return
      target = undefined
      editor().invalidateSavepoint()
    },
  })
  // Match useRecovery: markSaved synchronously changes which project the queue sees.
  function sync() {
    const project = draftProject()
    queue.update(project, `${target ?? 'a'}.pixproj`, project ? target : undefined)
  }
  onTestFinished(useEditor.subscribe(sync))
  return {
    ...queue,
    ...io,
    report,
    write,
    sync,
    setTarget(token?: string) {
      target = token
    },
    async save(width: number) {
      editor().resize(width, 240)
      queue.flush()
      return queue.settled()
    },
  }
}

function hold() {
  let finish!: () => void
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  return { pending, finish }
}

it('keeps newer queued edits local after an external file conflict', async () => {
  const s = session()
  const gate = hold()
  s.write.mockImplementationOnce(async () => {
    await gate.pending
    throw new ProjectConflictError()
  })
  editor().resize(321, 240)
  await vi.advanceTimersByTimeAsync(2000)
  editor().resize(322, 240)
  await vi.advanceTimersByTimeAsync(2000)
  gate.finish()
  await s.settled()
  await vi.advanceTimersByTimeAsync(11000)
  expect(s.write).toHaveBeenCalledOnce()
  expect(s.writeDraft).toHaveBeenCalledTimes(2)
  const latest = s.writeDraft.mock.calls[1][0]
  const { project } = await prepareProject(new Uint8Array(await latest.blob.arrayBuffer()))
  expect(project.width).toBe(322)
  expect(editor().dirty).toBe(true)
  expect(s.report.mock.lastCall?.[0].kind).toBe('saved')
})

it('keeps the paired draft when a quota rejection is followed by undo to that save point', async () => {
  const s = session()
  expect(await s.save(321)).toBe(true)
  expect(editor().dirty).toBe(false)
  s.writeDraft.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  expect(await s.save(322)).toBe(false)
  expect(editor().dirty).toBe(true)
  editor().undo()
  await vi.advanceTimersByTimeAsync(2000)
  expect(editor().dirty).toBe(false)
  expect(s.write).toHaveBeenCalledOnce()
  expect(s.removeDraft).not.toHaveBeenCalled()
})

it('retires a newer draft that commits after undo to the paired save point', async () => {
  const s = session()
  expect(await s.save(321)).toBe(true)
  const gate = hold()
  s.writeDraft.mockReturnValueOnce(gate.pending)
  editor().resize(322, 240)
  await vi.advanceTimersByTimeAsync(1500)
  expect(s.writeDraft).toHaveBeenCalledTimes(2)
  editor().undo()
  gate.finish()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.write).toHaveBeenCalledOnce()
  expect(s.removeDraft).toHaveBeenCalledOnce()
  expect(s.report.mock.lastCall?.[0].kind).not.toBe('project')
})

it('rechecks a queued undo cleanup after the next transaction aborts', async () => {
  const s = session()
  expect(await s.save(321)).toBe(true)
  const gate = hold()
  s.writeDraft.mockImplementationOnce(async () => {
    await gate.pending
    throw new DOMException('aborted', 'AbortError')
  })
  editor().resize(322, 240)
  await vi.advanceTimersByTimeAsync(1500)
  editor().undo()
  await vi.advanceTimersByTimeAsync(2000)
  gate.finish()
  await s.settled()
  expect(s.removeDraft).not.toHaveBeenCalled()
  expect(s.report.mock.lastCall?.[0].kind).toBe('project')
})

it('does not claim a paired save when a later transaction timed out with an unknown result', async () => {
  const s = session()
  expect(await s.save(321)).toBe(true)
  s.writeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
  expect(await s.save(322)).toBe(false)
  editor().undo()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.removeDraft).toHaveBeenCalledOnce()
  expect(s.report.mock.lastCall?.[0].kind).toBe('idle')
})

it('never reports a previous paired save after cleanup fails on open', async () => {
  const s = session()
  expect(await s.save(321)).toBe(true)
  await s.pause()
  s.setTarget('b')
  editor().loadProject(board(640))
  s.removeDraft.mockRejectedValueOnce(Error('storage unavailable'))
  expect(await s.clear()).toBe(false)
  s.resume()
  s.sync()
  editor().resize(641, 240)
  editor().undo()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.write).toHaveBeenCalledOnce()
  expect(s.writeDraft).toHaveBeenCalledOnce()
  expect(s.report.mock.lastCall?.[0].kind).not.toBe('project')
})

it('does not rewrite an untouched recovered draft on disabling and re-enabling autosave', async () => {
  const s = session(board(410))
  s.cancel()
  s.flush()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).not.toHaveBeenCalled()
  s.cancel()
  s.sync()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).not.toHaveBeenCalled()
  expect(await s.save(411)).toBe(true)
  expect(s.writeDraft).toHaveBeenCalledOnce()
  editor().undo()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).toHaveBeenCalledTimes(2)
  const draft = s.writeDraft.mock.lastCall![0]
  expect(new Uint8Array(await draft.blob.arrayBuffer())).toEqual(await encodeProject(board(410)))
  expect(s.write).not.toHaveBeenCalled()
  expect(editor().dirty).toBe(true)
})

it('preserves the exact recovered record after close fails and editing resumes without changes', async () => {
  const manifest = {
    format: 'pixel-studio',
    formatVersion: 1,
    project: { ...board(420), version: 1 },
    assets: [],
  }
  const bytes = encodeArchive(new Map([['project.json', Buffer.from(JSON.stringify(manifest))]]))
  const { project } = await prepareProject(bytes)
  const backup: storage.Draft = {
    version: 1,
    name: 'a.pixproj',
    savedAt: 12,
    blob: new Blob([bytes]),
  }
  vi.spyOn(storage, 'readDraft').mockResolvedValue(backup)
  const s = session(project)
  await s.pause()
  expect(await s.clear('close')).toBe(true)
  expect(await s.restoreAfterCloseFailure()).toBe(true)
  s.resume()
  s.sync()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.writeDraft).toHaveBeenCalledExactlyOnceWith(backup)
  expect(s.write).not.toHaveBeenCalled()
})

for (const missing of [true, false]) {
  it(`rechecks a timed-out close deletion when the record is ${missing ? 'missing' : 'unreadable'}`, async () => {
    const backup: storage.Draft = {
      version: 1,
      name: 'a.pixproj',
      savedAt: 12,
      blob: new Blob(['original']),
    }
    const read = vi.spyOn(storage, 'readDraft').mockResolvedValueOnce(backup)
    if (missing) read.mockResolvedValueOnce(null)
    else read.mockRejectedValueOnce(Error('offline'))
    const s = session(board(420))
    s.removeDraft.mockRejectedValueOnce(new storage.DraftTransactionTimeout())
    await s.pause()
    expect(await s.clear('close')).toBe(false)
    s.resume()
    s.sync()
    await vi.advanceTimersByTimeAsync(2000)
    expect(read).toHaveBeenCalledTimes(2)
    if (missing) expect(s.writeDraft).toHaveBeenCalledExactlyOnceWith(backup)
    else {
      expect(s.writeDraft).not.toHaveBeenCalled()
      expect(s.report.mock.lastCall?.[0].kind).toBe('error')
    }
  })
}

it('switching to draft only during native IO saves later edits locally and tracks the disk revision', async () => {
  const s = session()
  const gate = hold()
  s.write.mockReturnValueOnce(gate.pending)
  editor().resize(501, 240)
  await vi.advanceTimersByTimeAsync(1500)
  expect(s.write).toHaveBeenCalledOnce()
  editor().resize(502, 240)
  s.cancel()
  s.setTarget()
  s.sync()
  await vi.advanceTimersByTimeAsync(1500)
  gate.finish()
  await s.settled()
  expect(s.write).toHaveBeenCalledExactlyOnceWith(await encodeProject(board(501)), 'a')
  const draft = s.writeDraft.mock.lastCall![0]
  expect(new Uint8Array(await draft.blob.arrayBuffer())).toEqual(await encodeProject(board(502)))
  expect(editor().dirty).toBe(true)
  editor().undo()
  expect(editor().dirty).toBe(false)
})
