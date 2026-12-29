import type { DraftStatus, Project } from '../model'
import { captureProject } from './index'
import {
  CURRENT_DRAFT_VERSION,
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

export function createAutosave(
  report: (status: DraftStatus) => void,
  recovered: Project | null = null,
  io = { encodeDraft, writeDraft, removeDraft },
  file?: {
    write: (bytes: Uint8Array, token: string) => Promise<void>
    saved: (project: Project) => void
  },
) {
  let current = recovered
  let name: string | null = null
  let token: string | undefined
  let writing = false
  let paused = false
  let pairedAt: number | undefined
  let mayHaveDraft = recovered !== null
  let closingDraft: Draft | null = null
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
    if (token) {
      cancel()
      report({ kind: 'idle' })
    }
    if (writing) await tail
  }

  function resume() {
    paused = false
  }

  function clear(reason: 'discard' | 'savepoint' | 'close' = 'discard') {
    cancel()
    const { signal } = lifetime
    tail = tail.then(async () => {
      if (reason === 'savepoint' && (signal.aborted || current)) return true
      try {
        if (mayHaveDraft) {
          if (reason === 'close') {
            const previous = await readDraft()
            if (previous === 'invalid') throw new Error('草稿数据无效')
            closingDraft = previous
          }
          await io.removeDraft()
        }
        mayHaveDraft = false
        pairedAt = undefined
        if (!signal.aborted && !current) report({ kind: 'idle' })
        return true
      } catch {
        closingDraft = null
        if (!signal.aborted) report({ kind: 'error', message: '清理失败，旧草稿仍保留在本机' })
        return false
      }
    })
    return tail
  }

  function restoreAfterCloseFailure() {
    const backup = closingDraft
    closingDraft = null
    if (!backup) return Promise.resolve(true)
    tail = tail.then(async () => {
      if (mayHaveDraft) return true
      mayHaveDraft = true
      try {
        await io.writeDraft(backup)
        return true
      } catch {
        return false
      }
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
        pairedAt = undefined
        await io.writeDraft({ version: CURRENT_DRAFT_VERSION, name: snapshotName, savedAt, blob })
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
          else if (error instanceof Error && error.message.includes('256 MiB'))
            reason = '项目超过 256 MiB，请移除部分图片后保存'
          report({ kind: 'error', message: '自动保存失败，' + reason })
        }
        return false
      }
    })
  }

  function update(project: Project | null, projectName: string | null, target?: string) {
    if (paused || (project === current && target === token)) return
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
    if (token !== target) cancel()
    clearTimeout(cleanup)
    cleanup = undefined
    current = project
    name = projectName
    token = target
    retryPending = false
    if (queued) return
    if (!timer) {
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
