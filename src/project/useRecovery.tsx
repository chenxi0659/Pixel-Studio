import { useEffect, useRef, useState } from 'react'
import { draftProject, useEditor } from '../core/store'
import type { AutosaveMode, DraftStatus, Project } from '../model'
import { autosaveProject, ProjectConflictError, writeProject } from '../native/project'
import { RecoveryDialog } from '../ui/RecoveryDialog'
import { createAutosave } from './autosave'
import { readDraft, removeDraft, type Draft } from './draftStorage'
import { encodeProject, prepareProject, usesLegacyManifest } from './index'

const preference = 'pixel-studio:autosave-mode'

function readMode(): AutosaveMode {
  try {
    const value = localStorage.getItem(preference)
    if (value === 'off' || value === 'both') return value
  } catch {
    // Storage can be disabled independently of IndexedDB.
  }
  return 'draft'
}

interface ProjectFile {
  name: string | null
  token?: string
  writable: boolean
  conflicted?: boolean
}

export function useRecovery(ready: (restored?: Draft) => void) {
  const autosave = useRef<ReturnType<typeof createAutosave> | null>(null)
  const [mode, setMode] = useState(readMode)
  const modeRef = useRef(mode)
  const [file, showFile] = useState<ProjectFile>({ name: null, writable: false })
  const target = useRef(file)
  const [status, report] = useState<DraftStatus>({ kind: 'idle' })
  const [candidate, setCandidate] = useState<Draft | 'invalid' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const deciding = useRef(false)
  const lease = useRef<AbortController | null>(null)

  function setFile(next: ProjectFile) {
    target.current = next
    showFile(next)
  }

  function conflict(token: string) {
    if (target.current.token !== token) return
    // The store notifies sync synchronously. Drop the target before invalidating the revision.
    setFile({ name: target.current.name, writable: false, conflicted: true })
    useEditor.getState().invalidateSavepoint()
  }

  const projectWriter = {
    write: autosaveProject,
    saved: (project: Project) => useEditor.getState().markSaved(project),
    conflict,
  }

  async function save(project: Project, asNew: boolean) {
    // A dispatched automatic write may have reported a conflict while pause() was waiting.
    const current = target.current
    if (!asNew && current.conflicted) throw new ProjectConflictError()
    const token = asNew ? undefined : current.token
    try {
      return await writeProject(await encodeProject(project), token)
    } catch (error) {
      if (token && error instanceof ProjectConflictError) conflict(token)
      throw error
    }
  }

  function sync() {
    if (!autosave.current || modeRef.current === 'off') return
    const { name, token, writable } = target.current
    const project = draftProject()
    const both =
      modeRef.current === 'both' &&
      writable &&
      project?.version === 2 &&
      !usesLegacyManifest(project)
    autosave.current.update(project, name, both ? token : undefined)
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
    if (!candidate || deciding.current) return
    deciding.current = true
    setBusy(true)
    setError(null)
    try {
      if (action === 'skip') return skip('已保留原草稿，本次请手动保存')
      if (action === 'discard') {
        await removeDraft()
        autosave.current = createAutosave(report, null, undefined, projectWriter)
        ready()
      } else {
        if (candidate === 'invalid') return
        const bytes = new Uint8Array(await candidate.blob.arrayBuffer())
        const { project, publishAssets } = await prepareProject(bytes, 'editor')
        publishAssets()
        useEditor.getState().loadProject(project, 'draft')
        setFile({ name: candidate.name, writable: false })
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
  return { autosave, status, dialog, file, setFile, save, mode, changeMode, resume }
}
