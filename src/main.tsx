import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { EditorShell } from './ui'
import { StartScreen } from './ui/StartScreen'
import { initializeTheme } from './ui/theme'
import { StartupLayouts } from './ui/PresetChooser'
import { Workspace } from './canvas'
import {
  checkImportSize,
  enableImageDrop,
  pickImages,
  saveImage,
  listenDrop,
  guardClose,
} from './native'
import {
  blankProject,
  onAssetReferencesChanged,
  onEditError,
  retainedIds,
  useEditor,
} from './core/store'
import { shortcut } from './core/keys'
import { attachClipboard, clipboardAssetIds, copyPng } from './native/clipboard'
import { collect, importLayer } from './assets'
import { materialLayer } from './library/materials'
import {
  activateProject,
  listRecentProjects,
  openRecentProject,
  pickProject,
  type RecentProject,
} from './native/project'
import { checkLayerCount, prepareProject } from './project'
import { archiveHasArt, autosaveToken } from './project/writePolicy'
import { useRecovery } from './project/useRecovery'
import { isTauri } from '@tauri-apps/api/core'
import { layerPngs } from './export/layerPng'
import { saveLayerPngs } from './native/layerExport'
import { saveBrowserLayers } from './native/browserLayers'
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

type Screen = 'checking' | 'start' | 'layouts' | 'editor'

function checkCollageCount(count: number) {
  if (count < 2 || count > 100) throw Error('快速拼图需要选择 2–100 张图片')
}

function App() {
  const [screen, setScreen] = useState<Screen>('checking')
  const [recent, setRecent] = useState<RecentProject[] | 'browser' | 'loading' | 'error'>('loading')
  const [busy, setBusy] = useState<string | null>('正在检查本地草稿')
  const [notice, notify] = useState('')
  const [batch, setBatch] = useState<AbortController | null>(null)
  const running = useRef(true)
  const collectionPending = useRef(false)
  const busyRef = useRef(busy)
  const { autosave, status, dialog, file, setFile, save, mode, changeMode, resume, recoveryGuard } =
    useRecovery((draft) => {
      if (draft) notify('已恢复本地草稿，请保存为项目文件。')
      setScreen(draft ? 'editor' : 'start')
      running.current = false
      busyRef.current = null
      setBusy(null)
    })
  useEffect(() => {
    if (screen !== 'start') return
    let active = true
    listRecentProjects().then(
      (entries) => active && setRecent(entries),
      () => active && setRecent('error'),
    )
    return () => {
      active = false
    }
  }, [screen])
  function collectPending() {
    if (!collectionPending.current) return
    collectionPending.current = false
    collectUnused()
  }
  async function run(
    label: string,
    job: () => Promise<void | boolean>,
    report: (reason: string) => void = notify,
  ) {
    if (running.current) return false
    // Check the live gesture before capturing a project or requesting clipboard access.
    if (useEditor.getState().presetEdit) {
      report('请先应用或取消预览，或按 Esc 退出预设编辑')
      return false
    }
    if (useEditor.getState().redactionGesture) {
      report('请先松手提交打码，或按 Esc 取消当前操作')
      return false
    }
    if (useEditor.getState().cropDraft) {
      report('请先应用或取消裁剪')
      return false
    }
    running.current = true
    busyRef.current = label
    setBusy(label)
    notify('')
    try {
      return (await job()) !== false
    } catch (e) {
      report(message(e))
      return false
    } finally {
      running.current = false
      setBatch(null)
      busyRef.current = null
      // Drain deferred history changes even if a save failed. A rejected open stages its
      // images privately and, without a reference change, needs no global collection.
      collectPending()
      setBusy(null)
    }
  }
  function load(readFiles?: () => Promise<File[]>, quick = false) {
    // Drops arrive at the window even when a modal covers the board.
    if (readFiles && document.querySelector('[role="dialog"], [role="alertdialog"]')) return
    if (useEditor.getState().privacy) {
      notify('请先按 Esc 退出打码，再导入图片')
      return
    }
    run('正在导入图片', async () => {
      const inputs = await (readFiles
        ? readFiles()
        : pickImages(quick ? checkCollageCount : undefined))
      if (!inputs.length) return
      checkLayerCount(useEditor.getState().project.layers.length + inputs.length)
      checkImportSize(inputs)
      prepareForDecode()
      // A partial import can publish images even when it never commits a layer.
      collectionPending.current = true
      const { project, add } = useEditor.getState()
      const items: Layer[] = []
      const controller = new AbortController()
      if (inputs.length > 1) setBatch(controller)
      for (const file of inputs) {
        if (inputs.length > 1) setBusy(`正在导入图片 ${items.length + 1} / ${inputs.length}`)
        try {
          items.push(await importLayer(file, project, items.length))
        } catch (e) {
          // run() collects every uncommitted image in its finally block.
          throw Error(`本批图片未导入：${file.name} · ${message(e)}`)
        }
        if (controller.signal.aborted) {
          notify('本批导入已取消，未添加图层')
          return false
        }
      }
      if (!add(items)) return false
      if (quick) {
        useEditor.getState().selectMany(items.map((layer) => layer.id))
        setScreen('layouts')
      }
    })
  }
  async function insertMaterial(id: string) {
    if (useEditor.getState().privacy) return '请先按 Esc 退出打码'
    let reason = '无法插入素材，请稍后重试'
    const report = (text: string) => {
      reason = text
    }
    const ok = await run(
      '正在插入素材',
      async () => {
        const { project, add } = useEditor.getState()
        checkLayerCount(project.layers.length + 1)
        collectUnused()
        collectionPending.current = true
        const item = await materialLayer(id, project)
        const stop = onEditError(report)
        try {
          return add([item])
        } finally {
          stop()
        }
      },
      report,
    )
    notify('')
    return ok ? null : reason
  }
  function projectAction(label: string, job: () => Promise<void>) {
    if (useEditor.getState().privacy) {
      notify('请先按 Esc 退出打码')
      return
    }
    run(label, async () => {
      await autosave.current?.pause()
      try {
        await job()
      } finally {
        resume()
      }
    })
  }
  function saveProject(asNew = false) {
    projectAction('正在保存项目', async () => {
      finishPendingEdits()
      const project = useEditor.getState().project
      const target = await save(project, asNew)
      if (!target) return
      if (target.token === undefined) {
        notify('已发起项目下载，请确认文件已保存。项目包含原始素材。')
        return
      }
      setFile(target)
      useEditor.getState().markSaved(project)
      if (!useEditor.getState().dirty) await autosave.current?.clear()
      notify('项目已保存。项目包含原始素材，分享打码结果请使用导出的 PNG。')
    })
  }
  function openProject(recentId?: string) {
    projectAction('正在打开项目', async () => {
      if (
        useEditor.getState().dirty &&
        !window.confirm('成功打开项目后，将丢弃当前未保存的编辑及其本地草稿。继续吗？')
      )
        return
      const selected = await (recentId === undefined
        ? pickProject(file.token)
        : openRecentProject(recentId))
      if (!selected) return
      // Focus loss while choosing a file may already have pruned undo/redo history.
      collectPending()
      const { project, publishAssets, formatVersion } = await prepareProject(
        selected.bytes,
        'editor',
      )
      const opened = {
        name: selected.name,
        token: selected.token,
        formatVersion,
        hasArt: archiveHasArt(project),
      }
      try {
        await activateProject(opened.token, !!autosaveToken(opened, project))
      } catch (error) {
        publishAssets.discard()
        throw error
      }
      publishAssets()
      setFile(opened)
      useEditor.getState().loadProject(project)
      setScreen('editor')
      await autosave.current?.clear()
      notify('项目已打开')
    })
  }
  function newProject(width?: number, height?: number) {
    projectAction('正在新建项目', async () => {
      if (
        useEditor.getState().dirty &&
        !window.confirm('新建将丢弃当前图层、历史记录及其本地草稿。已保存的文件不受影响。继续吗？')
      )
        return
      const project = blankProject(width, height)
      await activateProject()
      setFile({ name: null })
      useEditor.getState().loadProject(project)
      setScreen('editor')
      void autosave.current?.clear()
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
        const controller = new AbortController()
        const { signal } = controller
        try {
          const blob = await renderImage(project, options && { ...options, format }, {
            signal,
            progress(percent) {
              if (signal.aborted) return
              setBatch(controller)
              setBusy('正在合成 PNG ' + percent + '%')
            },
          })
          signal.throwIfAborted()
          return blob
        } catch (error) {
          if (signal.aborted) throw Error('已取消 PNG 合成')
          throw error
        } finally {
          setBatch(null)
          setBusy(copy ? '正在复制 PNG 到系统剪贴板' : '正在保存 ' + name)
        }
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
  const projectWritable = useEditor(({ project }) => !!autosaveToken(file, project))
  const actions: Actions = {
    // 读取同一次事件循环里的实时忙碌状态，避免长任务刚结束时旧闭包仍吞掉快捷键。
    get busy() {
      return busyRef.current
    },
    dismissNotice: () => notify(''),
    projectName: file.name,
    autosaveMode: mode,
    projectWritable,
    projectConflict: !!file.conflicted,
    setAutosaveMode: (next) => {
      if (running.current) return
      if (!changeMode(next)) notify('自动保存设置仅本次生效，重启后请重新检查设置。')
    },
    openProject: () => openProject(),
    saveProject: () => saveProject(),
    saveProjectAs: () => saveProject(true),
    importImages: () => load(),
    insertMaterial,
    exportLayers: (ids, mode, windowId) =>
      void run('正在导出图层 PNG', async () => {
        const outputs = layerPngs(useEditor.getState().project, ids, mode, windowId)
        if (mode === 'merged') {
          const result = await saveImage(await outputs[0].render(), 'png')
          if (result)
            notify(result === 'download' ? '已发起 PNG 下载，请确认文件已保存。' : 'PNG 已导出')
          return
        }
        const save = isTauri() ? saveLayerPngs : saveBrowserLayers
        const controller = new AbortController()
        const folder = await save(
          outputs.map((o) => o.name),
          async (index) => {
            controller.signal.throwIfAborted()
            setBatch(controller)
            setBusy('正在导出图层 ' + (index + 1) + ' / ' + outputs.length)
            const image = await outputs[index].render()
            controller.signal.throwIfAborted()
            if (index === outputs.length - 1) setBatch(null)
            return image
          },
          controller.signal,
        )
        if (folder) notify('已导出 ' + outputs.length + ' 张 PNG 至 ' + folder)
      }),
    exportPng: () => exportImage(),
    exportImage,
    copyImage: (options) => exportImage(options, true),
    newProject: () => newProject(),
  }
  useEffect(() => {
    if (screen !== 'editor') return
    const keys = (event: KeyboardEvent) => shortcut(event, actions)
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  useEffect(() => onEditError(notify), [])
  useEffect(() => {
    if (screen === 'editor') {
      enableImageDrop().catch(() => notify('无法启用图片拖放，请使用“导入图片”。'))
    }
  }, [screen])
  // Keep the window listeners stable, including the browser's drop navigation guard.
  const canEdit = useEffectEvent(() => screen === 'editor' && !running.current)
  useEffect(() => {
    const unsub = onAssetReferencesChanged(() => {
      if (running.current) collectionPending.current = true
      else collectUnused()
    })
    const detach = attachClipboard(
      (files) => load(async () => files),
      () => !canEdit(),
      notify,
      collectUnused,
    )
    const drop = listenDrop((read) => {
      if (canEdit()) load(read)
    }).catch((e) => notify(message(e)))
    const canLeaveRecovery = () => busyRef.current === '正在检查本地草稿' && !recoveryGuard.current
    const close = guardClose(
      () => {
        const { dirty, project, presetEdit, presetGesture } = useEditor.getState()
        if (presetEdit?.mode === 'create' || presetGesture) return presetEdit
        return dirty ? project : null
      },
      async (discard) => {
        if (busyRef.current !== '正在关闭项目') return canLeaveRecovery()
        if (!discard && useEditor.getState().dirty) return false
        if (!autosave.current) return true
        const cleared = await autosave.current.clear('close')
        if (!cleared) notify('未能清除本地草稿，已取消关闭。请重试。')
        return cleared
      },
      async (error) => {
        let detail = message(error)
        if (busyRef.current === '正在关闭项目') {
          if ((await autosave.current?.restoreAfterCloseFailure()) === false)
            detail += '。原草稿未能恢复，请立即手动保存项目。'
        }
        notify('关闭失败：' + detail)
      },
      () => !running.current || canLeaveRecovery(),
      {
        async prepare() {
          if (running.current) return
          running.current = true
          busyRef.current = '正在关闭项目'
          setBusy(busyRef.current)
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
          await autosave.current?.pause()
        },
        resume() {
          if (busyRef.current !== '正在关闭项目') return
          running.current = false
          busyRef.current = null
          setBusy(null)
          resume()
        },
      },
    ).catch((error) => notify(message(error)))
    const guard = (e: BeforeUnloadEvent) => {
      const { dirty, presetEdit, presetGesture } = useEditor.getState()
      if (recoveryGuard.current || dirty || presetEdit?.mode === 'create' || presetGesture) {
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
      {screen === 'start' && (
        <StartScreen
          busy={!!busy}
          warning={status.kind === 'error' ? status.message : undefined}
          recent={recent}
          onFree={() => {
            if (!running.current) setScreen('editor')
          }}
          onQuick={() => load(undefined, true)}
          onNew={newProject}
          onOpen={actions.openProject}
          onRecent={openProject}
        />
      )}
      {(screen === 'editor' || screen === 'layouts') && (
        <EditorShell {...actions} draftStatus={status}>
          <Workspace />
        </EditorShell>
      )}
      {screen === 'layouts' && <StartupLayouts close={() => setScreen('editor')} />}
      {dialog}
      {busy && !dialog && (
        <div className="operation" role="status">
          <span>
            {busy}…
            {batch && (
              <button
                type="button"
                disabled={batch.signal.aborted}
                onClick={() => {
                  batch.abort()
                  setBusy('正在取消')
                }}
              >
                取消任务
              </button>
            )}
          </span>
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
initializeTheme()
createRoot(document.getElementById('root')!).render(<App />)
