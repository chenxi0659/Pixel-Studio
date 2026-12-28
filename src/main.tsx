import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { EditorShell } from './ui'
import { Workspace } from './canvas'
import { pickImages, savePng, listenDrop, guardClose } from './native'
import { retainedIds, useEditor } from './core/store'
import { shortcut } from './core/keys'
import { attachClipboard, clipboardAssetIds } from './native/clipboard'
import { collect, importLayer } from './assets'
import { pickProject, writeProject } from './native/project'
import { encodeProject, prepareProject } from './project'
import { renderPng } from './export/png'
import type { Actions, Layer } from './model'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
function collectUnused() {
  const keep = retainedIds()
  for (const id of clipboardAssetIds()) keep.add(id)
  collect(keep)
}
function App() {
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, notify] = useState('')
  const [projectName, setProjectName] = useState<string | null>(null)
  const projectToken = useRef<string | undefined>(undefined)
  const running = useRef(false)
  const busyRef = useRef<string | null>(null)
  function run(label: string, job: () => Promise<void>) {
    if (running.current) return
    if (useEditor.getState().cropDraft) {
      notify('请先应用或取消裁剪')
      return
    }
    running.current = true
    busyRef.current = label
    setBusy(label)
    notify('')
    job()
      .catch((e) => notify(message(e)))
      .finally(() => {
        running.current = false
        busyRef.current = null
        collectUnused()
        setBusy(null)
      })
  }
  function load(files?: File[]) {
    if (useEditor.getState().privacy) {
      notify('请先完成打码再导入图片')
      return
    }
    run('正在导入图片', async () => {
      const inputs = files ?? (await pickImages())
      const { project, add } = useEditor.getState()
      const items: Layer[] = [],
        errors: string[] = []
      for (const file of inputs) {
        try {
          items.push(await importLayer(file, project, items.length))
        } catch (e) {
          errors.push(file.name + ' · ' + message(e))
        }
      }
      add(items)
      if (errors.length)
        notify(
          errors.slice(0, 3).join(' / ') +
            (errors.length > 3 ? ' 等 ' + errors.length + ' 个错误' : ''),
        )
    })
  }
  function projectAction(label: string, job: () => Promise<void>) {
    if (useEditor.getState().privacy) {
      notify('请先完成打码')
      return
    }
    run(label, job)
  }
  function saveProject(asNew = false) {
    projectAction('正在保存项目', async () => {
      const editor = useEditor.getState()
      editor.finishAdjustments()
      editor.finishDecoration()
      editor.endTextEdit()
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
      notify('项目已保存。项目包含原始素材，分享打码结果请使用导出的 PNG。')
    })
  }
  const actions: Actions = {
    // 读取同一次事件循环里的实时忙碌状态，避免长任务刚结束时旧闭包仍吞掉快捷键。
    get busy() {
      return busyRef.current
    },
    projectName,
    openProject: () =>
      projectAction('正在打开项目', async () => {
        if (
          useEditor.getState().dirty &&
          !window.confirm('打开项目将替换当前未保存的编辑。继续吗？')
        )
          return
        const selected = await pickProject(projectToken.current)
        if (!selected) return
        const { project, publishAssets } = await prepareProject(selected.bytes)
        publishAssets()
        useEditor.getState().loadProject(project)
        projectToken.current = selected.token
        setProjectName(selected.name)
        notify('项目已打开')
      }),
    saveProject: () => saveProject(),
    saveProjectAs: () => saveProject(true),
    importImages: () => load(),
    exportPng: () =>
      run('正在导出 PNG', async () => {
        await new Promise((resolve) => setTimeout(resolve, 30))
        const blob = await renderPng(useEditor.getState().project)
        if (await savePng(blob)) notify('PNG 已导出')
      }),
    newProject: () => {
      if (
        !running.current &&
        (!useEditor.getState().dirty ||
          window.confirm('新建将清除当前图层与历史记录。已导出的 PNG 不受影响。继续吗？'))
      ) {
        useEditor.getState().reset()
        projectToken.current = undefined
        setProjectName(null)
      }
    },
  }
  useEffect(() => {
    const keys = (event: KeyboardEvent) => shortcut(event, actions)
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  useEffect(() => {
    const unsub = useEditor.subscribe((s, old) => {
      if (s.project !== old.project && !running.current) collectUnused()
    })
    const detach = attachClipboard(load, () => running.current, notify)
    const drop = listenDrop(load, (e) => notify(message(e))).catch((e) => notify(message(e)))
    const close = guardClose(() => useEditor.getState().dirty || running.current).catch((e) =>
      notify(message(e)),
    )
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
      <EditorShell {...actions}>
        <Workspace />
      </EditorShell>
      {busy && (
        <div className="operation" role="status">
          <span>{busy}…</span>
        </div>
      )}
      {notice && (
        <button className="notice" role="status" onClick={() => notify('')}>
          {notice} ×
        </button>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
