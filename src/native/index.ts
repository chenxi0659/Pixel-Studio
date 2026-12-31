import { isTauri, invoke } from '@tauri-apps/api/core'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { confirm, open } from '@tauri-apps/plugin-dialog'
import { readFile, stat } from '@tauri-apps/plugin-fs'
import { exportFormats } from '../export/formats'
import type { ExportFormat } from '../model'

const formats = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp'],
  ['bmp', 'image/bmp'],
])
const extensions = [...formats.keys()]
const maxFileSize = 64 * 1024 * 1024
const maxBatchSize = 256 * 1024 * 1024

function checkFileSize(size: number, total: number) {
  if (!size) throw new Error('文件为空。')
  if (size > maxFileSize) throw new Error('单张图片不能超过 64 MiB。')
  if (total + size > maxBatchSize) throw new Error('单次导入不能超过 256 MiB，请分批导入。')
}

// Clipboard images may have no extension. Check the whole batch before decoding anything.
export function checkImportSize(files: readonly File[]) {
  let total = 0
  for (const file of files) {
    checkFileSize(file.size, total)
    total += file.size
  }
}

function validateFile(name: string, size: number, total: number) {
  const mime = formats.get(name.split('.').pop()?.toLowerCase() ?? '')
  if (!mime) throw new Error('仅支持 PNG、JPEG、WebP 和 BMP 图片。')
  checkFileSize(size, total)
  return mime
}

function browserFiles(list: ArrayLike<File> | null) {
  const files = Array.from(list ?? [])
  let total = 0
  for (const file of files) {
    validateFile(file.name, file.size, total)
    total += file.size
  }
  return files
}

async function nativeFiles(paths: string[], signal?: AbortSignal) {
  // Read sequentially to avoid buffering concurrent IPC responses for a large batch.
  const files: File[] = []
  let total = 0
  for (const path of paths) {
    signal?.throwIfAborted()
    const name = path.split(/[\\/]/).pop() ?? ''
    const info = await stat(path)
    signal?.throwIfAborted()
    if (!info.isFile) throw new Error('请选择图片文件，暂不支持文件夹。')
    const type = validateFile(name, info.size, total)
    const data = await readFile(path)
    signal?.throwIfAborted()
    validateFile(name, data.byteLength, total)
    files.push(new File([data], name, { type }))
    total += data.byteLength
  }
  return files
}

export async function pickImages(
  checkCount?: (count: number) => void,
  signal?: AbortSignal,
): Promise<File[]> {
  signal?.throwIfAborted()
  if (isTauri()) {
    const paths = await open({ multiple: true, filters: [{ name: '图片', extensions }] })
    signal?.throwIfAborted()
    if (paths?.length) checkCount?.(paths.length)
    return nativeFiles(paths ?? [], signal)
  }

  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = extensions.map((ext) => '.' + ext).join(',')
    input.onchange = () => {
      try {
        signal?.throwIfAborted()
        if (input.files?.length) checkCount?.(input.files.length)
        resolve(browserFiles(input.files))
      } catch (error) {
        reject(error)
      }
    }
    input.oncancel = () => resolve([])
    input.click()
  })
}

// Independent generators do not enter the project command queue. Serialize
// the window-close decision with native image writes in both directions.
let pendingWrites = 0
let closing = false

export async function saveImage(blob: Blob, format: ExportFormat): Promise<boolean | 'download'> {
  const { mime, extension } = exportFormats[format]
  if (!blob.size || blob.type !== mime) throw new Error('导出数据与图片格式不符')
  if (isTauri()) {
    if (closing) throw Error('正在关闭窗口，请稍后重试')
    pendingWrites++
    try {
      return await invoke<boolean>(`save_${format}`, new Uint8Array(await blob.arrayBuffer()))
    } finally {
      pendingWrites--
    }
  }
  const link = document.createElement('a')
  link.download = `Pixel Studio.${extension}`
  link.href = URL.createObjectURL(blob)
  try {
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
  }
  return 'download'
}

export async function enableImageDrop() {
  if (isTauri()) await invoke<void>('enable_image_drop')
}

// Accept or discard the drop synchronously; start I/O only inside the editor's import job.
export async function listenDrop(
  onDrop: (read: () => Promise<File[]>) => void,
): Promise<() => void> {
  if (isTauri()) {
    return getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'drop') onDrop(() => nativeFiles(payload.paths))
    })
  }

  const prevent = (event: DragEvent) => event.preventDefault()
  function drop(event: DragEvent) {
    event.preventDefault()
    if (!event.dataTransfer?.files.length) return
    // DataTransfer is only readable during this event.
    const files = Array.from(event.dataTransfer.files)
    onDrop(async () => browserFiles(files))
  }
  window.addEventListener('dragover', prevent)
  window.addEventListener('drop', drop)
  return () => {
    window.removeEventListener('dragover', prevent)
    window.removeEventListener('drop', drop)
  }
}

export async function guardClose(
  getUnsavedRevision: () => object | null,
  beforeClose?: (discard: boolean) => Promise<boolean>,
  onError?: (error: unknown) => void,
  canRequestClose: () => boolean = () => true,
  autosave?: { prepare: () => Promise<void>; resume: () => void },
): Promise<() => void> {
  if (!isTauri()) return () => {}
  const currentWindow = getCurrentWindow()
  return currentWindow.onCloseRequested(async (event) => {
    event.preventDefault()
    if (closing || pendingWrites || !canRequestClose()) return
    closing = true
    let destroyed = false
    try {
      if (autosave) await autosave.prepare()
      const revision = getUnsavedRevision()
      const checkRevision = () => {
        if (getUnsavedRevision() !== revision) throw new Error('项目已更改，请重新确认退出')
      }
      if (revision) {
        const question = '退出将丢弃当前未保存的修改及其本地草稿，不影响已保存的项目。确定退出吗？'
        const confirmed = await confirm(question, {
          title: '退出 Pixel Studio',
          kind: 'warning',
          okLabel: '丢弃并退出',
          cancelLabel: '继续编辑',
        }).catch(() => window.confirm(question))
        if (!confirmed) return
        checkRevision()
      }
      if (beforeClose && !(await beforeClose(revision !== null))) return
      checkRevision()
      await currentWindow.destroy()
      destroyed = true
    } catch (error) {
      await onError?.(error)
    } finally {
      closing = false
      if (!destroyed) autosave?.resume()
    }
  })
}
