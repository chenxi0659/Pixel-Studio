import type { DraftStatus, Project } from '../model'
import { captureProject } from './index'
import { removeDraft, writeDraft } from './draftStorage'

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
) {
  let current = recovered
  let name: string | null = null
  let stored = recovered !== null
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
    lifetime.abort()
    lifetime = new AbortController()
  }

  function clear() {
    cancel()
    const { signal } = lifetime
    tail = tail.then(async () => {
      try {
        if (stored) await io.removeDraft()
        stored = false
        if (!signal.aborted && !current) report({ kind: 'idle' })
        return true
      } catch {
        if (!signal.aborted) report({ kind: 'error', message: '清理失败，旧草稿仍保留在本机' })
        return false
      }
    })
    return tail
  }

  function flush() {
    if (cleanup) {
      void clear()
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
      const savedAt = Date.now()
      report({ kind: 'saving' })
      try {
        const blob = await io.encodeDraft(project, signal)
        if (signal.aborted) return true
        await io.writeDraft({ version: 1, name: snapshotName, savedAt, blob })
        stored = true
        if (!signal.aborted && project === current) report({ kind: 'saved', savedAt })
        return true
      } catch (error) {
        if (!signal.aborted && project === current) {
          retryPending = true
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

  function update(project: Project | null, projectName: string | null) {
    if (project === current) return
    if (!project) {
      cancel()
      report({ kind: 'idle' })
      cleanup = setTimeout(clear, 1500)
      return
    }
    clearTimeout(cleanup)
    cleanup = undefined
    current = project
    name = projectName
    retryPending = false
    if (queued) return
    if (!timer) {
      report({ kind: 'pending' })
      deadline = performance.now() + 10000
    }
    clearTimeout(timer)
    timer = setTimeout(flush, Math.min(1500, deadline - performance.now()))
  }

  return { update, flush, clear, cancel, settled: () => tail }
}
