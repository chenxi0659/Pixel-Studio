import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listenDrop, guardClose, pickImages, savePng } from './index'

const native = vi.hoisted(() => ({
  isTauri: vi.fn(() => true),
  invoke: vi.fn(),
  confirm: vi.fn(),
  onCloseRequested: vi.fn(),
  onDragDropEvent: vi.fn(),
  open: vi.fn(),
  readFile: vi.fn(),
  stat: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => native)
vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: () => native }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => native }))
vi.mock('@tauri-apps/plugin-dialog', () => native)
vi.mock('@tauri-apps/plugin-fs', () => native)

beforeEach(() => vi.clearAllMocks())

describe('desktop boundary', () => {
  it('skips the window guard in browsers', async () => {
    native.isTauri.mockReturnValueOnce(false)
    const cleanup = await guardClose(() => true)
    cleanup()
    expect(native.onCloseRequested).not.toHaveBeenCalled()
  })
  it('prompts on dirty close, suppresses repeated requests and respects the response', async () => {
    let dirty = false
    await guardClose(() => dirty)
    const callback = native.onCloseRequested.mock.calls[0][0]
    const event = { preventDefault: vi.fn() }
    await callback(event)
    expect(native.confirm).not.toHaveBeenCalled()
    dirty = true
    native.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await Promise.all([callback(event), callback(event)])
    expect(native.confirm).toHaveBeenCalledTimes(1)
    expect(event.preventDefault).toHaveBeenCalledTimes(2)
    await callback(event)
    expect(native.confirm).toHaveBeenCalledTimes(2)
    expect(event.preventDefault).toHaveBeenCalledTimes(2)
  })
  it('checks the size before reading large native files', async () => {
    native.open.mockResolvedValueOnce(['photo.jpg'])
    native.stat.mockResolvedValueOnce({ size: 64 * 1024 * 1024 + 1, isFile: true })
    await expect(pickImages()).rejects.toThrow('64 MiB')
    expect(native.readFile).not.toHaveBeenCalled()
  })
  it('sends just the encoded bytes to the native dialog and respects cancellation', async () => {
    native.invoke.mockResolvedValueOnce(false)
    const data = new Uint8Array([137, 80, 78, 71])
    expect(await savePng(new Blob([data]))).toBe(false)
    expect(native.invoke).toHaveBeenCalledWith('save_png', data)
  })
})

describe('Tauri drop bridge', () => {
  it('only reads completed drops in order and returns native cleanup', async () => {
    const cleanup = vi.fn(),
      load = vi.fn(),
      fail = vi.fn()
    native.onDragDropEvent.mockResolvedValueOnce(cleanup)
    native.stat.mockResolvedValue({ isFile: true, size: 1 })
    native.readFile.mockResolvedValue(new Uint8Array([42]))
    const detach = await listenDrop(load, fail)
    const callback = native.onDragDropEvent.mock.calls[0][0]
    const paths = ['D:\\相册\\照片.PNG', 'D:/images/b.jpg']
    callback({ payload: { type: 'enter', paths } })
    expect(native.stat).not.toHaveBeenCalled()
    callback({ payload: { type: 'drop', paths } })
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce())
    const files = load.mock.calls[0][0] as File[]
    expect(files.map((file) => [file.name, file.type])).toEqual([
      ['照片.PNG', 'image/png'],
      ['b.jpg', 'image/jpeg'],
    ])
    expect(fail).not.toHaveBeenCalled()
    detach()
    expect(cleanup).toHaveBeenCalledOnce()
  })
  it('forwards denied native drops without reading files', async () => {
    const load = vi.fn(),
      fail = vi.fn()
    const error = Error('access denied')
    native.stat.mockRejectedValueOnce(error)
    await listenDrop(load, fail)
    native.onDragDropEvent.mock.calls[0][0]({ payload: { type: 'drop', paths: ['private.png'] } })
    await vi.waitFor(() => expect(fail).toHaveBeenCalledWith(error))
    expect(native.readFile).not.toHaveBeenCalled()
    expect(load).not.toHaveBeenCalled()
  })
})
