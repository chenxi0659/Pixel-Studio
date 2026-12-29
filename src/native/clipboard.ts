import { expandGroupSelection } from '../core/selection'
import { copyLayers } from '../core/copyLayers'
import { collectAssetIds } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer } from '../model'

const format = 'application/x-pixel-studio-layers'
let snapshot: { token: string; layers: Layer[] } | undefined
let writingImage = false

function readReference(data: DataTransfer, type: string) {
  try {
    return data.getData(type)
  } catch {
    // Some WebViews refuse individual formats even when the other one is readable.
    return ''
  }
}

/** Start the write during the click, while the browser still has user activation. */
export async function copyPng(render: () => Promise<Blob>) {
  if (writingImage) throw new Error('上次复制仍在等待系统响应，请稍后再试或导出为文件')
  const clipboard = navigator.clipboard
  if (!clipboard?.write || typeof ClipboardItem === 'undefined')
    throw new Error('当前环境不支持复制图片，请导出为文件')

  const image = render()
  const write = async () => clipboard.write([new ClipboardItem({ 'image/png': image })])
  // Write while user activation is live. A permission denial can precede the encoder.
  writingImage = true
  const copied = write()
    .then(
      () => true,
      () => false,
    )
    .finally(() => {
      writingImage = false
    })
  // Never release assets mid-render. Only bound the subsequent wait for the OS.
  await image
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Clipboard.write cannot be aborted. Prevent a second export racing the first one.
        reject(new Error('等待剪贴板超时，图片仍可能稍后写入。可继续编辑或导出为文件。'))
      }, 30_000)
    })
    if (!(await Promise.race([copied, timeout])))
      throw new Error('无法写入系统剪贴板，请检查窗口焦点和剪贴板权限，或导出为文件')
  } finally {
    clearTimeout(timer)
  }
}

export function clipboardAssetIds(): string[] {
  return snapshot ? [...collectAssetIds(snapshot.layers)] : []
}

export function attachClipboard(
  load: (files: File[]) => void,
  busy: () => boolean,
  notify: (message: string) => void,
  onReplace?: () => void,
): () => void {
  function handle(event: ClipboardEvent) {
    const data = event.clipboardData
    const editor = useEditor.getState()
    if (
      !data ||
      event.defaultPrevented ||
      busy() ||
      editor.cropDraft ||
      editor.privacy ||
      document.querySelector('[role="dialog"],[role="menu"],[role="alertdialog"]') ||
      (event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.closest('input,textarea,select,[role="slider"],[role="textbox"]')))
    )
      return

    if (event.type === 'paste') {
      // DataTransfer becomes unavailable after this event. Take files synchronously.
      const images = Array.from(data.files).filter(
        (file) =>
          file.type.startsWith('image/') ||
          (!file.type && /\.(png|jpe?g|bmp|webp)$/i.test(file.name)),
      )
      if (images.length) {
        event.preventDefault()
        load(images)
        return
      }
      if (!snapshot) return
      if (readReference(data, format) !== snapshot.token &&
          readReference(data, 'text/plain') !== snapshot.token) return
      event.preventDefault()
      let items: Layer[]
      try {
        items = copyLayers(snapshot.layers, editor.project.layers, 'paste')
      } catch (error) {
        notify(`无法粘贴图层：${error instanceof Error ? error.message : String(error)}`)
        return
      }
      editor.add(items, 'paste')
      return
    }

    const selection = new Set(expandGroupSelection(editor.project.layers, editor.selectedIds))
    const layers = editor.project.layers.filter((layer) => selection.has(layer.id))
    if (!editor.selectedId || !layers.length) return
    const cut = event.type === 'cut'
    event.preventDefault()
    if (writingImage) {
      notify('上次复制仍在等待系统响应，图层已保留')
      return
    }
    if (cut && layers.some((layer) => layer.locked)) {
      notify('请先解锁选中的图层再剪切')
      return
    }

    const write = () => {
      // The system clipboard carries an opaque reference, never raw project data.
      let token: string
      let copied: Layer[]
      let previousText = ''
      let attemptedWrite = false
      const restore = () => {
        try {
          if (previousText) data.setData('text/plain', previousText)
          else data.clearData('text/plain')
        } catch {
          // The DataTransfer may be read-only after a failed native write.
        }
      }
      try {
        // Finish all fallible preparation before replacing a still-usable reference.
        previousText = data.getData('text/plain')
        copied = structuredClone(layers)
        token = 'Pixel Studio · ' + crypto.randomUUID()
        if (token === snapshot?.token) throw Error('剪贴板引用重复')
        attemptedWrite = true
        data.setData('text/plain', token)
        // A read-only DataTransfer may ignore setData without throwing.
        if (data.getData('text/plain') !== token) throw new Error('剪贴板未接受图层引用')
      } catch {
        if (attemptedWrite) restore()
        notify('无法写入剪贴板，图层已保留')
        return false
      }
      try {
        // Leave the optional type untouched until the required plain write succeeds.
        data.setData(format, token)
      } catch {
        // Some WebViews accept only the plain-text fallback.
      }
      // Pin these assets before the removal triggers synchronous collection.
      snapshot = { token, layers: copied }
      return true
    }
    if (cut ? !editor.remove(editor.selectedId, write) : !write()) return
    if (!cut) onReplace?.()
    notify((cut ? '已剪切 ' : '已复制 ') + layers.length + ' 个图层')
  }

  const events = ['copy', 'cut', 'paste'] as const
  for (const name of events) window.addEventListener(name, handle)
  return () => {
    for (const name of events) window.removeEventListener(name, handle)
  }
}
