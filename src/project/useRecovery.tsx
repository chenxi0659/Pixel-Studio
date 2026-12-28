import { useEffect, useRef, useState } from 'react'
import { draftProject, useEditor } from '../core/store'
import type { DraftStatus } from '../model'
import { RecoveryDialog } from '../ui/RecoveryDialog'
import { createAutosave } from './autosave'
import { readDraft, removeDraft, type Draft } from './draftStorage'
import { prepareProject } from './index'

export function useRecovery(projectName: string | null, ready: (restored?: Draft) => void) {
  const autosave = useRef<ReturnType<typeof createAutosave> | null>(null)
  const [status, report] = useState<DraftStatus>({ kind: 'idle' })
  const [candidate, setCandidate] = useState<Draft | 'invalid' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const deciding = useRef(false)
  const lease = useRef<AbortController | null>(null)

  function skip(message: string) {
    lease.current?.abort()
    autosave.current?.cancel()
    autosave.current = null
    report({ kind: 'error', message })
    setCandidate(null)
    ready()
  }

  useEffect(() => {
    const lifetime = new AbortController()
    lease.current = lifetime
    const { signal } = lifetime
    const timeout = setTimeout(() => skip('检查草稿超时，本次请手动保存项目'), 10000)
    const released = new Promise<void>((resolve) => {
      signal.onabort = () => {
        clearTimeout(timeout)
        resolve()
      }
    })
    async function start() {
      await navigator.locks.request(
        'pixel-studio:local-draft',
        { ifAvailable: true },
        async (lock) => {
          if (signal.aborted) return
          if (!lock) return skip('其他窗口正在使用草稿，本窗口请手动保存')
          const draft = await Promise.race([readDraft(), released])
          if (signal.aborted) return
          clearTimeout(timeout)
          if (draft) setCandidate(draft)
          else {
            autosave.current = createAutosave(report)
            ready()
          }
          await released
          await autosave.current?.settled()
        },
      )
    }
    start().catch(() => {
      if (!signal.aborted) skip('本地草稿不可用，请手动保存项目')
    })
    const flush = () => {
      if (document.hidden) autosave.current?.flush()
    }
    document.addEventListener('visibilitychange', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      autosave.current?.cancel()
      lifetime.abort()
    }
  }, [])

  useEffect(() => {
    return useEditor.subscribe(() => autosave.current?.update(draftProject(), projectName))
  }, [projectName])

  async function decide(action: 'recover' | 'discard' | 'skip') {
    if (!candidate || deciding.current) return
    deciding.current = true
    setBusy(true)
    setError(null)
    try {
      if (action === 'skip') return skip('已保留原草稿，本次请手动保存')
      if (action === 'discard') {
        await removeDraft()
        autosave.current = createAutosave(report)
        ready()
      } else {
        if (candidate === 'invalid') return
        const bytes = new Uint8Array(await candidate.blob.arrayBuffer())
        const { project, publishAssets } = await prepareProject(bytes)
        publishAssets()
        useEditor.getState().loadProject(project, 'draft')
        autosave.current = createAutosave(report, project)
        report({ kind: 'saved', savedAt: candidate.savedAt })
        ready(candidate)
      }
      setCandidate(null)
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : '请稍后重试'
      setError(action === 'recover' ? '恢复失败：' + reason : '未能删除草稿，请重试或保留草稿')
    } finally {
      deciding.current = false
      setBusy(false)
    }
  }

  const dialog = candidate && (
    <RecoveryDialog
      name={candidate === 'invalid' ? null : candidate.name}
      savedAt={candidate === 'invalid' ? null : candidate.savedAt}
      error={error ?? (candidate === 'invalid' ? '草稿已损坏或版本不受支持' : null)}
      busy={busy}
      onRecover={() => void decide('recover')}
      onDiscard={() => void decide('discard')}
      onSkip={() => void decide('skip')}
    />
  )
  return { autosave, status, dialog }
}
