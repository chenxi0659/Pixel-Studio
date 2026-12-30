import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activateProject,
  autosaveProject,
  listRecentProjects,
  openRecentProject,
  pickProject,
  ProjectConflictError,
  writeProject,
} from './project'

const native = vi.hoisted(() => ({
  isTauri: vi.fn(() => true),
  invoke: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => native)

function encodedProject(name: string, token: string, bytes: Uint8Array) {
  const header = new TextEncoder().encode(JSON.stringify({ name, token }))
  const result = new Uint8Array(4 + header.length + bytes.length)
  new DataView(result.buffer).setUint32(0, header.length, true)
  result.set(header, 4)
  result.set(bytes, 4 + header.length)
  return result.buffer
}

beforeEach(() => vi.clearAllMocks())

describe('desktop project IO', () => {
  it('lists only on desktop and opens an entry by id using a new candidate grant', async () => {
    native.isTauri.mockReturnValueOnce(false)
    await expect(listRecentProjects()).resolves.toBe('browser')
    expect(native.invoke).not.toHaveBeenCalled()
    const name = '草图.pixproj'
    const entries = [
      { name, id: 'first' },
      { name, id: 'second' },
    ]
    native.invoke.mockResolvedValueOnce(entries)
    expect(await listRecentProjects()).toEqual(entries)
    const bytes = Uint8Array.of(80, 75, 3, 4)
    native.invoke.mockResolvedValueOnce(encodedProject(name, 'fresh', bytes))
    expect(await openRecentProject(entries[1].id)).toEqual({ name, token: 'fresh', bytes })
    expect(native.invoke.mock.calls).toEqual([
      ['list_recent_projects'],
      ['open_recent_project', { id: 'second' }],
    ])
  })

  it('rejects invalid recent listings and truncated project data without activating a grant', async () => {
    native.invoke.mockResolvedValueOnce([{ name: 'invalid.pixproj' }])
    await expect(listRecentProjects()).rejects.toThrow('列表不可用')
    native.invoke.mockResolvedValueOnce(Uint8Array.of(1, 2, 3).buffer)
    await expect(openRecentProject('id')).rejects.toThrow('无效数据')
    expect(native.invoke).toHaveBeenCalledTimes(2)
  })
  it('distinguishes a changed file from a retryable write failure for both commands', async () => {
    const bytes = Uint8Array.of(80, 75, 3, 4)
    for (const write of [writeProject, autosaveProject]) {
      native.invoke.mockRejectedValueOnce('PROJECT_CHANGED')
      await expect(write(bytes, 'current')).rejects.toBeInstanceOf(ProjectConflictError)
      native.invoke.mockRejectedValueOnce('保存项目失败：文件占用')
      await expect(write(bytes, 'current')).rejects.toBe('保存项目失败：文件占用')
    }
  })

  it('distinguishes opening a legacy project, activating a current one and revocation', async () => {
    await activateProject('legacy')
    await activateProject('current', true)
    await activateProject()
    expect(native.invoke.mock.calls).toEqual([
      ['activate_project', { token: 'legacy', writable: false }],
      ['activate_project', { token: 'current', writable: true }],
      ['activate_project', { token: undefined, writable: false }],
    ])
  })

  it('never falls back to a dialog or download on automatic writes', async () => {
    const bytes = Uint8Array.of(80, 75, 3, 4)
    native.isTauri.mockReturnValueOnce(false)
    await expect(autosaveProject(bytes, 'current')).rejects.toThrow('授权')
    await expect(autosaveProject(bytes, '')).rejects.toThrow('授权')
    native.invoke.mockRejectedValueOnce('项目已被占用')
    await expect(autosaveProject(bytes, 'current')).rejects.toBe('项目已被占用')
    expect(native.invoke).toHaveBeenCalledExactlyOnceWith('autosave_project', bytes, {
      headers: { 'x-pixel-project-token': 'current' },
    })
  })
  it('passes the current selection grant while opening and decodes a binary result', async () => {
    const bytes = Uint8Array.of(80, 75, 3, 4)
    native.invoke.mockResolvedValueOnce(encodedProject('带空格 的项目.pixproj', '2', bytes))
    expect(await pickProject('1')).toEqual({ name: '带空格 的项目.pixproj', token: '2', bytes })
    expect(native.invoke).toHaveBeenCalledWith('open_project', { currentToken: '1' })
  })

  it('reports cancellation without changing the selected project', async () => {
    native.invoke.mockResolvedValueOnce(new ArrayBuffer(0))
    expect(await pickProject()).toBeNull()
    native.invoke.mockResolvedValueOnce(null)
    expect(await writeProject(Uint8Array.of(80, 75, 3, 4))).toBeNull()
  })

  it('rejects a truncated binary response', async () => {
    native.invoke.mockResolvedValueOnce(Uint8Array.of(10, 0, 0, 0, 1).buffer)
    await expect(pickProject()).rejects.toThrow('无效数据')
  })

  it('sends the opaque grant as a header and preserves raw project bytes', async () => {
    const data = Uint8Array.of(80, 75, 3, 4)
    native.invoke.mockResolvedValueOnce({ name: 'demo.pixproj', token: '7' })
    expect(await writeProject(data, '7')).toEqual({ name: 'demo.pixproj', token: '7' })
    expect(native.invoke).toHaveBeenCalledWith('save_project', data, {
      headers: { 'x-pixel-project-token': '7' },
    })
    await expect(writeProject(new Uint8Array())).rejects.toThrow('项目文件为空')
    expect(native.invoke).toHaveBeenCalledOnce()
  })
})
