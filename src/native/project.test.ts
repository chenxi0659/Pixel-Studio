import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickProject, writeProject } from './project'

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
