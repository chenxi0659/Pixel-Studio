import { useEffect, useRef, useState } from 'react'
import { draftProject, useEditor } from '../core/store'
import type { AutosaveMode, DraftStatus, Project } from '../model'
import { autosaveProject, ProjectConflictError, writeProject } from '../native/project'
import { RecoveryDialog } from '../ui/RecoveryDialog'
import { checkBackup, createAutosave } from './autosave'
import { DraftTransactionTimeout, readDraft, removeDraft, type Draft } from './draftStorage'
import { encodeProject, prepareProject } from './index'
import {
  archiveHasArt,
  archiveVersion,
  autosaveToken,
  saveToken,
  type ProjectFile,
} from './writePolicy'

const preference = 'pixel-studio:autosave-mode'
const uncertain = '无法确认本地草稿是否仍在，本次请手动保存项目'

function readMode(): AutosaveMode {
  try {
    const value = localStorage.getItem(preference)
    if (value === 'off' || value === 'both') return value
  } catch {
    // Storage can be disabled independently of IndexedDB.
  }
  return 'draft'
}

export function useRecovery(ready: (restored?: Draft) => void) {
  const autosave = useRef<ReturnType<typeof createAutosave> | null>(null)
  const [mode, setMode] = useState(readMode)
  const modeRef = useRef(mode)
  const [file, showFile] = useState<ProjectFile>({ name: null })
  const target = useRef(file)
  const [status, report] = useState<DraftStatus>({ kind: 'idle' })
  const [candidate, setCandidate] = useState<Draft | 'invalid' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [unverified, setUnverified] = useState(false)
  const [busy, setBusy] = useState(false)
  // Close and reload events may arrive before the next dialog render.
  const recoveryGuard = useRef<'deciding' | 'memory-only' | null>(null)
  const lease = useRef<AbortController | null>(null)

  function setFile(next: ProjectFile) {
    target.current = next
    showFile(next)
  }

  function conflict(token: string) {
    if (target.current.token !== token) return
    // The store notifies sync synchronously. Drop the target before invalidating the revision.
    setFile({ name: target.current.name, conflicted: true })
    useEditor.getState().invalidateSavepoint()
  }

  const projectWriter = {
    write: autosaveProject,
    saved: (project: Project) => useEditor.getState().markSaved(project),
    conflict,
  }

  async function save(project: Project, asNew: boolean) {
    // A dispatched automatic write may have reported a conflict while pause() was waiting.
    const formatVersion = archiveVersion(project)
    const hasArt = archiveHasArt(project)
    const token = saveToken(target.current, formatVersion, asNew, hasArt)
    try {
      const saved = await writeProject(await encodeProject(project), token)
      return saved && { ...saved, formatVersion, hasArt }
    } catch (error) {
      if (token && error instanceof ProjectConflictError) conflict(token)
      throw error
    }
  }

  function sync() {
    if (!autosave.current || modeRef.current === 'off') return
    const project = draftProject()
    const token =
      modeRef.current === 'both' && project ? autosaveToken(target.current, project) : undefined
    autosave.current.update(project, target.current.name, token)
  }

  function changeMode(next: AutosaveMode) {
    if (next !== modeRef.current) {
      modeRef.current = next
      setMode(next)
      if (autosave.current) {
        autosave.current.cancel()
        report({ kind: 'idle' })
        sync()
      }
    }
    try {
      localStorage.setItem(preference, next)
      return true
    } catch {
      return false
    }
  }

  function resume() {
    autosave.current?.resume()
    sync()
  }

  function skip(message: string, restored?: Draft) {
    lease.current?.abort()
    autosave.current?.cancel()
    autosave.current = null
    report({ kind: 'error', paused: true, message })
    setCandidate(null)
    ready(restored)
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
            autosave.current = createAutosave(report, null, undefined, projectWriter)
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

  useEffect(() => useEditor.subscribe(sync), [])

  async function decide(action: 'recover' | 'discard' | 'skip') {
    if (!candidate || recoveryGuard.current === 'deciding') return
    let unresolved = unverified
    recoveryGuard.current = 'deciding'
    setBusy(true)
    setError(null)
    try {
      if (action === 'skip') {
        if (
          unverified &&
          candidate !== 'invalid' &&
          !window.confirm('跳过恢复会丢弃内存中的副本。若本机草稿已删除，将无法恢复。继续吗？')
        )
          return
        unresolved = false
        return skip(unverified ? uncertain : '已保留原草稿，本次请手动保存')
      }
      if (action === 'discard') {
        try {
          await removeDraft()
        } catch (failure) {
          if (!(failure instanceof DraftTransactionTimeout)) throw failure
          const result = await checkBackup(candidate)
          unresolved = result === 'unknown'
          if (result !== 'missing') {
            if (result === 'present') setError('未能删除草稿，请重试或保留草稿')
            return
          }
        }
        unresolved = false
        autosave.current = createAutosave(report, null, undefined, projectWriter)
        ready()
      } else {
        if (candidate === 'invalid') return
        const bytes = new Uint8Array(await candidate.blob.arrayBuffer())
        const { project, publishAssets } = await prepareProject(bytes, 'editor')
        publishAssets()
        useEditor.getState().loadProject(project, 'draft')
        setFile({ name: candidate.name })
        if (unverified) {
          unresolved = false
          return skip(uncertain, candidate)
        }
        autosave.current = createAutosave(
          report,
          { project, savedAt: candidate.savedAt },
          undefined,
          projectWriter,
        )
        report({ kind: 'saved', savedAt: candidate.savedAt })
        ready(candidate)
      }
      setCandidate(null)
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : '请稍后重试'
      setError(action === 'recover' ? '恢复失败：' + reason : '未能删除草稿，请重试')
    } finally {
      recoveryGuard.current = unresolved && candidate !== 'invalid' ? 'memory-only' : null
      setUnverified(unresolved)
      setBusy(false)
    }
  }

  const dialog = candidate && (
    <RecoveryDialog
      name={candidate === 'invalid' ? null : candidate.name}
      savedAt={candidate === 'invalid' ? null : candidate.savedAt}
      error={error ?? (candidate === 'invalid' ? '草稿已损坏或版本不受支持' : null)}
      unverified={unverified}
      busy={busy}
      onRecover={() => void decide('recover')}
      onDiscard={() => void decide('discard')}
      onSkip={() => void decide('skip')}
    />
  )
  return { autosave, status, dialog, file, setFile, save, mode, changeMode, resume, recoveryGuard }
}
