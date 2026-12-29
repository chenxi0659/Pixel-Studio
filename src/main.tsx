import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { EditorShell } from './ui'
import { Workspace } from './canvas'
import { checkImportSize, pickImages, saveImage, listenDrop, guardClose } from './native'
import { draftProject, onAssetReferencesChanged, onEditError, retainedIds, useEditor } from './core/store'
import { shortcut } from './core/keys'
import { attachClipboard, clipboardAssetIds, copyPng } from './native/clipboard'
import { collect, importLayer } from './assets'
import { pickProject, writeProject } from './native/project'
import { checkLayerCount, encodeProject, prepareProject } from './project'
import { useRecovery } from './project/useRecovery'
import { renderImage } from './export/image'
import { exportFormats } from './export/formats'
import type { Actions, ExportOptions, Layer } from './model'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
function collectUnused() {
  const keep = retainedIds()
  for (const id of clipboardAssetIds()) keep.add(id)
  collect(keep)
}
function finishPendingEdits() {
  const editor = useEditor.getState()
  editor.finishAdjustments()
  editor.finishDecoration()
  editor.endTextEdit()
}

function prepareForDecode() {
  // A drop can arrive before blur. File jobs suspend collection while adding assets,
  // so release pruned history once here, before the first image is staged.
  finishPendingEdits()
  collectUnused()
}

function App() {
  const [busy, setBusy] = useState<string | null>('正在检查本地草稿')
  const [notice, notify] = useState('')
  const [projectName, setProjectName] = useState<string | null>(null)
  const projectToken = useRef<string | undefined>(undefined)
  const running = useRef(true)
  const collectionPending = useRef(false)
  const busyRef = useRef(busy)
  const { autosave, status, dialog } = useRecovery(projectName, (draft) => {
    if (draft) {
      projectToken.current = undefined
      setProjectName(draft.name)
      notify('已恢复本地草稿，请保存为项目文件。')
    }
    running.current = false
    busyRef.current = null
    setBusy(null)
  })
  function collectPending() {
    if (!collectionPending.current) return
    collectionPending.current = false
    collectUnused()
  }
  async function run(label: string, job: () => Promise<void | boolean>) {
    if (running.current) return false
    // Check the live gesture before capturing a project or requesting clipboard access.
    if (useEditor.getState().redactionGesture) {
      notify('请先松手提交打码，或按 Esc 取消当前操作')
      return false
    }
    if (useEditor.getState().cropDraft) {
      notify('请先应用或取消裁剪')
      return false
    }
    running.current = true
    busyRef.current = label
    setBusy(label)
    notify('')
    try {
      return (await job()) !== false
    } catch (e) {
      notify(message(e))
      return false
    } finally {
      running.current = false
      busyRef.current = null
      // Drain deferred history changes even if a save failed. A rejected open stages its
      // images privately and, without a reference change, needs no global collection.
      collectPending()
      setBusy(null)
    }
  }
  function load(readFiles?: () => Promise<File[]>) {
    // Drops arrive at the window even when a modal covers the board.
    if (readFiles && document.querySelector('[role="dialog"], [role="alertdialog"]')) return
    if (useEditor.getState().privacy) {
      notify('请先按 Esc 退出打码，再导入图片')
      return
    }
    run('正在导入图片', async () => {
      const inputs = await (readFiles ?? pickImages)()
      if (!inputs.length) return
      checkLayerCount(useEditor.getState().project.layers.length + inputs.length)
      checkImportSize(inputs)
      prepareForDecode()
      // A partial import can publish images even when it never commits a layer.
      collectionPending.current = true
      const { project, add } = useEditor.getState()
      const items: Layer[] = []
      for (const file of inputs) {
        try {
          items.push(await importLayer(file, project, items.length))
        } catch (e) {
          // run() collects every uncommitted image in its finally block.
          throw Error(`本批图片未导入：${file.name} · ${message(e)}`)
        }
      }
      return add(items)
    })
  }
  function projectAction(label: string, job: () => Promise<void>) {
    if (useEditor.getState().privacy) {
      notify('请先按 Esc 退出打码')
      return
    }
    run(label, job)
  }
  function saveProject(asNew = false) {
    projectAction('正在保存项目', async () => {
      finishPendingEdits()
      const project = useEditor.getState().project
      const target = await writeProject(
        await encodeProject(project),
        asNew ? undefined : projectToken.current,
      )
      if (!target) return
      if (target.token === undefined) {
        notify('已发起项目下载，请确认文件已保存。项目包含原始素材。')
        return
      }
      projectToken.current = target.token
      setProjectName(target.name)
      useEditor.getState().markSaved(project)
      if (!useEditor.getState().dirty) await autosave.current?.clear()
      notify('项目已保存。项目包含原始素材，分享打码结果请使用导出的 PNG。')
    })
  }
  function exportImage(options?: ExportOptions, copy = false) {
    const format = copy ? 'png' : (options?.format ?? 'png')
    const { name } = exportFormats[format]
    return run(copy ? '正在复制 PNG 到系统剪贴板' : `正在导出 ${name}`, async () => {
      const { project } = useEditor.getState()
      const render = async () => {
        // Give the busy indicator a chance to paint before synchronous layer composition.
        await new Promise((resolve) => setTimeout(resolve, 30))
        return renderImage(project, options && { ...options, format })
      }
      if (copy) {
        await copyPng(render)
        notify('PNG 图片已复制到系统剪贴板')
        return
      }
      const result = await saveImage(await render(), format)
      if (!result) return false
      if (result === 'download') notify(`已发起 ${name} 下载，请确认文件已保存。`)
      else notify(`${name} 已导出`)
    })
  }
  const actions: Actions = {
    // 读取同一次事件循环里的实时忙碌状态，避免长任务刚结束时旧闭包仍吞掉快捷键。
    get busy() {
      return busyRef.current
    },
    dismissNotice: () => notify(''),
    projectName,
    openProject: () =>
      projectAction('正在打开项目', async () => {
        if (
          useEditor.getState().dirty &&
          !window.confirm('成功打开项目后，将丢弃当前未保存的编辑及其本地草稿。继续吗？')
        )
          return
        const selected = await pickProject(projectToken.current)
        if (!selected) return
        // Focus loss while choosing a file may already have pruned undo/redo history.
        collectPending()
        const { project, publishAssets } = await prepareProject(selected.bytes)
        publishAssets()
        useEditor.getState().loadProject(project)
        projectToken.current = selected.token
        setProjectName(selected.name)
        await autosave.current?.clear()
        notify('项目已打开')
      }),
    saveProject: () => saveProject(),
    saveProjectAs: () => saveProject(true),
    importImages: () => load(),
    exportPng: () => exportImage(),
    exportImage,
    copyImage: (options) => exportImage(options, true),
    newProject: () => {
      if (
        !running.current &&
        (!useEditor.getState().dirty ||
          window.confirm(
            '新建将丢弃当前图层、历史记录及其本地草稿。已保存的文件不受影响。继续吗？',
          ))
      ) {
        useEditor.getState().reset()
        void autosave.current?.clear()
        projectToken.current = undefined
        setProjectName(null)
      }
    },
  }
  useEffect(() => {
    if (!busy) autosave.current?.update(draftProject(), projectName)
  }, [autosave, busy, projectName])
  useEffect(() => {
    const keys = (event: KeyboardEvent) => shortcut(event, actions)
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  useEffect(() => onEditError(notify), [])
  useEffect(() => {
    const unsub = onAssetReferencesChanged(() => {
      if (running.current) collectionPending.current = true
      else collectUnused()
    })
    const detach = attachClipboard(
      (files) => load(async () => files),
      () => running.current,
      notify,
      collectUnused,
    )
    const drop = listenDrop(load).catch((e) => notify(message(e)))
    const close = guardClose(
      () => {
        const { dirty, project } = useEditor.getState()
        return dirty ? project : null
      },
      async (discard) => {
        if (running.current) return busyRef.current === '正在检查本地草稿'
        if (!autosave.current) return true
        if (!discard && useEditor.getState().dirty) return false
        running.current = true
        busyRef.current = '正在关闭项目'
        setBusy(busyRef.current)
        const cleared = await autosave.current.clear('close')
        if (!cleared) {
          running.current = false
          busyRef.current = null
          setBusy(null)
          notify('未能清除本地草稿，已取消关闭。请重试。')
        }
        return cleared
      },
      async (error) => {
        let detail = message(error)
        if (busyRef.current === '正在关闭项目') {
          if ((await autosave.current?.restoreAfterCloseFailure()) === false)
            detail += '。原草稿未能恢复，请立即手动保存项目。'
          running.current = false
          busyRef.current = null
          setBusy(null)
        }
        notify('关闭失败：' + detail)
      },
      () => !running.current || busyRef.current === '正在检查本地草稿',
    ).catch((error) => notify(message(error)))
    const guard = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().dirty) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => {
      unsub()
      detach()
      void close.then((fn) => fn?.())
      void drop.then((fn) => fn?.())
      window.removeEventListener('beforeunload', guard)
    }
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => notify(''), 6000)
    return () => clearTimeout(timer)
  }, [notice])
  return (
    <>
      <EditorShell {...actions} draftStatus={status}>
        <Workspace />
      </EditorShell>
      {dialog}
      {busy && !dialog && (
        <div className="operation" role="status">
          <span>{busy}…</span>
        </div>
      )}
      {notice && (
        <button className="notice" role="status" onClick={actions.dismissNotice}>
          {notice} ×
        </button>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
