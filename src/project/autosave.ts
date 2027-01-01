import type { DraftStatus, Project } from '../model'
import { ProjectConflictError } from '../native/project'
import { captureProject } from './index'
import {
  CURRENT_DRAFT_VERSION,
  DraftTransactionTimeout,
  readDraft,
  removeDraft,
  writeDraft,
  type Draft,
} from './draftStorage'

async function encodeDraft(project: Project, signal: AbortSignal) {
  const snapshot = captureProject(project)
  const worker = new Worker(new URL('./draft.worker.ts', import.meta.url), { type: 'module' })
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<Blob>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('打包草稿超时')), 60000)
      signal.onabort = () => reject(signal.reason)
      worker.onmessage = ({ data }: MessageEvent<Blob | string>) => {
        if (data instanceof Blob) resolve(data)
        else reject(Error(data))
      }
      worker.onerror = worker.onmessageerror = () => reject(Error('无法打包草稿'))
      worker.postMessage(snapshot)
    })
  } finally {
    clearTimeout(timeout)
    signal.onabort = null
    worker.terminate()
  }
}

// A new transaction runs after the timed-out one, even if its completion event was late.
export async function checkBackup(draft: Draft | 'invalid') {
  try {
    const stored = await readDraft()
    if (stored === null) return 'missing'
    if (draft === 'invalid') return stored === 'invalid' ? 'present' : 'unknown'
    if (
      stored === 'invalid' ||
      stored.savedAt !== draft.savedAt ||
      stored.version !== draft.version ||
      stored.name !== draft.name ||
      stored.blob.size !== draft.blob.size
    )
      return 'unknown'
    // IndexedDB clones Blobs. Compare in chunks only on timeout, without loading two archives.
    const chunk = 1024 * 1024
    for (let start = 0; start < draft.blob.size; start += chunk) {
      const a = new Uint8Array(await draft.blob.slice(start, start + chunk).arrayBuffer())
      const b = new Uint8Array(await stored.blob.slice(start, start + chunk).arrayBuffer())
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return 'unknown'
    }
    return 'present'
  } catch {
    return 'unknown'
  }
}

export function createAutosave(
  report: (status: DraftStatus) => void,
  recovered: { project: Project; savedAt: number } | null = null,
  io = { encodeDraft, writeDraft, removeDraft },
  file?: {
    write: (bytes: Uint8Array, token: string) => Promise<void>
    saved: (project: Project) => void
    conflict: (token: string) => void
  },
) {
  let current = recovered?.project ?? null
  let name: string | null = null
  let token: string | undefined
  let writing = false
  let paused = false
  let pausedProject: Project | null = null
  let pairedAt: number | undefined
  let mayHaveDraft = recovered !== null
  let closingDraft: { draft: Draft; pairedAt?: number; project: Project | null } | null = null
  // A timed-out delete can commit even when reading it back or rolling it back fails.
  // Keep the original Blob for a later close attempt, never for a different document.
  let retryBackup: Draft | null = null
  let unverified: Project | null = null
  const recoveryError: DraftStatus = {
    kind: 'error',
    message: '无法确认本地草稿，请立即手动保存项目',
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  let cleanup: ReturnType<typeof setTimeout> | undefined
  let deadline = 0
  let queued = false
  let retryPending = false
  let tail = Promise.resolve(true)
  let lifetime = new AbortController()

  function cancel() {
    clearTimeout(cleanup)
    cleanup = undefined
    clearTimeout(timer)
    timer = undefined
    queued = false
    retryPending = false
    current = null
    token = undefined
    lifetime.abort()
    lifetime = new AbortController()
  }

  // File dialogs and close decisions must see the actual disk revision. A queued
  // write can be dropped, but one already sent to the OS must finish first.
  async function pause() {
    paused = true
    pausedProject = current
    if (token) {
      cancel()
      report({ kind: 'idle' })
    }
    if (writing) await tail
  }

  function resume() {
    paused = false
    pausedProject = null
  }

  function unconfirmedDraft(project: Project | null, signal: AbortSignal, backup: Draft | null) {
    pairedAt = undefined
    if (signal.aborted || current) return
    if (backup) retryBackup = backup
    unverified = project
    report(recoveryError)
  }

  async function restoreBackup(draft: Draft) {
    try {
      await io.writeDraft(draft)
      return true
    } catch (error) {
      return error instanceof DraftTransactionTimeout && (await checkBackup(draft)) === 'present'
    }
  }

  function clear(reason: 'discard' | 'savepoint' | 'close' = 'discard') {
    const project = pausedProject ?? current ?? recovered?.project ?? null
    cancel()
    if (reason === 'discard') {
      recovered = null
      retryBackup = null
      unverified = null
    }
    const { signal } = lifetime
    tail = tail.then(async () => {
      // Invalidate the previous document after pending transactions, even if removal fails.
      if (reason === 'discard') pairedAt = undefined
      if (reason === 'savepoint') {
        if (signal.aborted || current) return true
        // Undo may have queued this cleanup before the preceding transaction aborted.
        if (pairedAt !== undefined) {
          report({ kind: 'project', savedAt: pairedAt })
          return true
        }
      }
      let previous: Draft | null = null
      try {
        if (mayHaveDraft) {
          if (reason === 'close') {
            const record = await readDraft()
            if (record === 'invalid') throw new Error('草稿数据无效')
            previous = record
            if (record) await io.removeDraft()
            else previous = retryBackup
          } else await io.removeDraft()
        }
        closingDraft = previous && { draft: previous, pairedAt, project }
        retryBackup = null
        mayHaveDraft = false
        unverified = null
        if (!closingDraft) recovered = null
        pairedAt = undefined
        if (!signal.aborted && !current) report({ kind: 'idle' })
        return true
      } catch (error) {
        closingDraft = null
        // A failed cleanup cancels closing without invoking restoreAfterCloseFailure.
        let retained =
          reason === 'close' ? previous !== null : !(error instanceof DraftTransactionTimeout)
        if (previous && error instanceof DraftTransactionTimeout) {
          const state = await checkBackup(previous)
          retained = state === 'missing' ? await restoreBackup(previous) : state === 'present'
        }
        if (!retained) unconfirmedDraft(project, signal, previous)
        else if (!signal.aborted && !current)
          report({ kind: 'error', message: '清理失败，旧草稿仍保留在本机' })
        return false
      }
    })
    return tail
  }

  function restoreAfterCloseFailure() {
    const backup = closingDraft
    closingDraft = null
    if (!backup) return Promise.resolve(true)
    const { signal } = lifetime
    tail = tail.then(async () => {
      if (mayHaveDraft) return true
      mayHaveDraft = true
      if (!(await restoreBackup(backup.draft))) {
        unconfirmedDraft(backup.project, signal, backup.draft)
        return false
      }
      pairedAt = backup.pairedAt
      if (!signal.aborted && !current && pairedAt !== undefined)
        report({ kind: 'project', savedAt: pairedAt })
      return true
    })
    return tail
  }

  function flush() {
    if (cleanup) {
      void clear('savepoint')
      return
    }
    if (!timer && !retryPending) return
    retryPending = false
    clearTimeout(timer)
    timer = undefined
    queued = true
    const { signal } = lifetime
    tail = tail.then(async () => {
      if (signal.aborted || !current) return true
      queued = false
      const project = current
      const snapshotName = name
      const destination = token
      const savedAt = Date.now()
      report({ kind: 'saving' })
      let committed = false
      try {
        const blob = await io.encodeDraft(project, signal)
        if (signal.aborted || project !== current) return true
        mayHaveDraft = true
        const previousPair = pairedAt
        pairedAt = undefined
        try {
          await io.writeDraft({ version: CURRENT_DRAFT_VERSION, name: snapshotName, savedAt, blob })
          retryBackup = null
        } catch (error) {
          // A rejected transaction leaves the old record intact. A timeout can be ambiguous.
          if (!(error instanceof DraftTransactionTimeout)) pairedAt = previousPair
          throw error
        }
        if (signal.aborted || project !== current) return true
        if (!destination || !file) {
          report({ kind: 'saved', savedAt })
          return true
        }
        committed = true
        const bytes = new Uint8Array(await blob.arrayBuffer())
        if (signal.aborted || project !== current) return true
        report({ kind: 'writing' })
        writing = true
        try {
          await file.write(bytes, destination)
        } catch (error) {
          if (!(error instanceof ProjectConflictError)) throw error
          // The file changed even if undo, pause or a mode switch retired this request.
          // Cancel any queued save-point deletion and keep newer drafts local.
          if (!current) cancel()
          if (token === destination) token = undefined
          file.conflict(destination)
          if (!signal.aborted && project === current)
            report({ kind: 'error', message: `草稿已保留，${error.message}` })
          return false
        } finally {
          writing = false
        }
        // Even undo to the *previous* save point can abort this signal. The
        // completed write still changed the file. Recompute dirty from its snapshot.
        pairedAt = savedAt
        file.saved(project)
        return true
      } catch (error) {
        if (!signal.aborted && project === current) {
          retryPending = true
          if (committed) {
            report({ kind: 'error', message: '项目写入失败，草稿已保留，请手动保存或另存为' })
            return false
          }
          let reason = '请手动保存项目'
          if (error instanceof Error && error.name === 'QuotaExceededError') reason = '本地空间不足'
          else if (error instanceof Error && error.message.includes('ZIP32'))
            reason = '项目超过 ZIP32 格式容量，请移除部分图片后保存'
          report({ kind: 'error', message: '自动保存失败，' + reason })
        }
        return false
      }
    })
  }

  function update(project: Project | null, projectName: string | null, target?: string) {
    if (paused || (project === current && target === token)) return
    // Resume must neither overwrite an unreadable record nor claim an unverified save.
    if (project && project === unverified) {
      current = project
      token = target
      report(recoveryError)
      return
    }
    unverified = null
    // Cancelling the queue (e.g. turning autosave off) does not edit a recovered V1 draft.
    if (recovered && project === recovered.project && !target) {
      current = project
      report({ kind: 'saved', savedAt: recovered.savedAt })
      return
    }
    recovered = null
    if (!project) {
      if (!current) return
      cancel()
      if (pairedAt !== undefined) {
        report({ kind: 'project', savedAt: pairedAt })
        return
      }
      report({ kind: 'idle' })
      cleanup = setTimeout(() => void clear('savepoint'), 1500)
      return
    }
    // Undo can change file eligibility on every edit. Retire the old destination
    // without restarting the ten-second limit for this batch of unsaved edits.
    const pending = timer !== undefined || queued
    if (token !== target) cancel()
    clearTimeout(cleanup)
    cleanup = undefined
    current = project
    name = projectName
    token = target
    retryPending = false
    if (queued) return
    if (!pending) {
      report({ kind: 'pending' })
      deadline = performance.now() + 10000
    }
    clearTimeout(timer)
    timer = setTimeout(flush, Math.min(1500, deadline - performance.now()))
  }

  return {
    update,
    flush,
    clear,
    cancel,
    pause,
    resume,
    restoreAfterCloseFailure,
    settled: () => tail,
  }
}
