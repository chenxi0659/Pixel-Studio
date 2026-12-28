import { expandGroupSelection } from '../core/selection'
import { useEditor } from '../core/store'
import type { Layer } from '../model'

const format = 'application/x-pixel-studio-layers'
let snapshot: { token: string; layers: Layer[] } | undefined

/** Start the write during the click, while the browser still has user activation. */
export async function copyPng(render: () => Promise<Blob>) {
  const clipboard = navigator.clipboard
  if (!clipboard?.write || typeof ClipboardItem === 'undefined')
    throw new Error('当前环境不支持复制图片，请导出为文件')

  const image = render()
  const write = async () => clipboard.write([new ClipboardItem({ 'image/png': image })])
  // A denied write can settle before the renderer. Keep assets and the busy lock until both finish.
  const [encoded, copied] = await Promise.allSettled([image, write()])
  if (encoded.status === 'rejected') throw encoded.reason
  if (copied.status === 'rejected')
    throw new Error('无法写入系统剪贴板，请检查窗口焦点和剪贴板权限，或导出为文件')
}

export function clipboardAssetIds(): string[] {
  return [
    ...new Set(
      snapshot?.layers
        .map((layer) => layer.assetId)
        .filter((id): id is string => typeof id === 'string') ?? [],
    ),
  ]
}

function pastedLayers(layers: Layer[]): Layer[] {
  const groups = new Map<string, string>()
  return layers.map((layer) => {
    const copy = structuredClone(layer)
    copy.id = crypto.randomUUID()
    copy.x += 24
    copy.y += 24
    if (layer.groupId) {
      const group = groups.get(layer.groupId) ?? crypto.randomUUID()
      groups.set(layer.groupId, group)
      copy.groupId = group
    }
    return copy
  })
}

export function attachClipboard(
  load: (files: File[]) => void,
  busy: () => boolean,
  notify: (message: string) => void,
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
      if (!snapshot || (data.getData(format) || data.getData('text/plain')) !== snapshot.token)
        return
      event.preventDefault()
      const items = pastedLayers(snapshot.layers)
      editor.add(items)
      if (items.length > 1) editor.selectMany(items.map((item) => item.id))
      return
    }

    const selection = new Set(expandGroupSelection(editor.project.layers, editor.selectedIds))
    const layers = editor.project.layers.filter((layer) => selection.has(layer.id))
    if (!editor.selectedId || !layers.length) return
    const cut = event.type === 'cut'
    event.preventDefault()
    if (cut && layers.some((layer) => layer.locked)) {
      notify('请先解锁选中的图层再剪切')
      return
    }

    // The system clipboard carries an opaque reference, never raw project data.
    const token = 'Pixel Studio · ' + crypto.randomUUID()
    try {
      data.setData('text/plain', token)
    } catch {
      notify('无法写入剪贴板，图层已保留')
      return
    }
    try {
      data.setData(format, token)
    } catch {
      // Some WebViews accept only the plain-text fallback.
    }
    snapshot = { token, layers: structuredClone(layers) }
    // Publish asset references before remove() triggers synchronous collection.
    if (cut) editor.remove(editor.selectedId)
    notify((cut ? '已剪切 ' : '已复制 ') + layers.length + ' 个图层')
  }

  const events = ['copy', 'cut', 'paste'] as const
  for (const name of events) window.addEventListener(name, handle)
  return () => {
    for (const name of events) window.removeEventListener(name, handle)
  }
}
