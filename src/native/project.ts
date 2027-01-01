import { invoke, isTauri } from '@tauri-apps/api/core'
import { MAX_ARCHIVE_BYTES } from '../project/archive'

const extension = /\.pixproj$/i
const defaultName = 'Pixel Studio.pixproj'

export class ProjectConflictError extends Error {
  constructor() {
    super('项目文件已在外部更改或移走，请另存为')
  }
}

function projectWriteError(error: unknown): never {
  if (error === 'PROJECT_CHANGED') throw new ProjectConflictError()
  throw error
}

interface ProjectFile {
  name: string
  token?: string
}

interface ProjectInput extends ProjectFile {
  bytes: Uint8Array
}

function checkSize(size: number) {
  if (size === 0) throw new Error('项目文件为空')
  if (size > MAX_ARCHIVE_BYTES) throw new Error('项目文件超过 ZIP32 格式容量')
}

function decodeNativeProject(result: ArrayBuffer): ProjectInput | null {
  if (!result.byteLength) return null
  if (result.byteLength < 5) throw new Error('打开项目返回了无效数据')
  const length = new DataView(result).getUint32(0, true)
  const offset = length + 4
  if (!length || offset > result.byteLength) throw new Error('打开项目返回了无效数据')
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(result, 4, length))) as {
    name?: unknown
    token?: unknown
  }
  if (typeof metadata.name !== 'string' || typeof metadata.token !== 'string')
    throw new Error('打开项目返回了无效文件信息')
  const bytes = new Uint8Array(result, offset)
  checkSize(bytes.byteLength)
  return { name: metadata.name, token: metadata.token, bytes }
}

export interface RecentProject {
  id: string
  name: string
}

export async function listRecentProjects(): Promise<RecentProject[] | 'browser'> {
  if (!isTauri()) return 'browser'
  const entries = await invoke<RecentProject[]>('list_recent_projects')
  if (
    !Array.isArray(entries) ||
    entries.some((entry) => typeof entry?.id !== 'string' || typeof entry.name !== 'string')
  )
    throw Error('最近项目列表不可用')
  return entries
}

export async function openRecentProject(id: string): Promise<ProjectInput | null> {
  return decodeNativeProject(await invoke<ArrayBuffer>('open_recent_project', { id }))
}

export async function pickProject(currentToken?: string): Promise<ProjectInput | null> {
  if (isTauri()) {
    const result = await invoke<ArrayBuffer>('open_project', { currentToken })
    return decodeNativeProject(result)
  }

  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pixproj'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) {
        resolve(null)
        return
      }
      try {
        if (!extension.test(file.name)) throw new Error('请选择 .pixproj 项目文件')
        checkSize(file.size)
        const bytes = new Uint8Array(await file.arrayBuffer())
        checkSize(bytes.byteLength)
        resolve({ name: file.name, bytes })
      } catch (error) {
        reject(error)
      }
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export async function writeProject(bytes: Uint8Array, token?: string): Promise<ProjectFile | null> {
  checkSize(bytes.byteLength)
  if (isTauri())
    return invoke<ProjectFile | null>(
      'save_project',
      bytes,
      token === undefined ? undefined : { headers: { 'x-pixel-project-token': token } },
    ).catch(projectWriteError)

  const link = document.createElement('a')
  link.download = defaultName
  const blob = new Blob(
    [
      bytes.buffer instanceof ArrayBuffer
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : Uint8Array.from(bytes),
    ],
    { type: 'application/zip' },
  )
  const url = URL.createObjectURL(blob)
  link.href = url
  try {
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  return { name: defaultName }
}

/** Only an opened and fully validated document may take over the current grant. */
export async function activateProject(token?: string, writable = false) {
  if (isTauri()) await invoke<void>('activate_project', { token, writable })
}

export async function autosaveProject(bytes: Uint8Array, token: string) {
  checkSize(bytes.byteLength)
  if (!isTauri() || !token) throw Error('当前项目未获自动写入授权')
  await invoke<void>('autosave_project', bytes, {
    headers: { 'x-pixel-project-token': token },
  }).catch(projectWriteError)
}
