import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listenDrop, guardClose, pickImages, saveImage } from './index'

type CloseHandler = (event: { preventDefault(): void }) => Promise<void>

const native = vi.hoisted(() => ({
  isTauri: vi.fn(() => true),
  invoke: vi.fn(),
  confirm: vi.fn(),
  onCloseRequested: vi.fn<(handler: CloseHandler) => Promise<() => void>>(),
  destroy: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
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

function requestClose() {
  const callback = native.onCloseRequested.mock.calls[0][0]
  const event = { preventDefault: vi.fn() }
  const closing = callback(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  return closing
}

describe('desktop boundary', () => {
  const revision = {}
  it('skips the window guard in browsers', async () => {
    native.isTauri.mockReturnValueOnce(false)
    const beforeClose = vi.fn()
    const cleanup = await guardClose(() => revision, beforeClose)
    cleanup()
    expect(native.onCloseRequested).not.toHaveBeenCalled()
    expect(beforeClose).not.toHaveBeenCalled()
    expect(native.destroy).not.toHaveBeenCalled()
  })
  it('destroys a clean window once without prompting', async () => {
    await guardClose(() => null)
    await requestClose()
    expect(native.confirm).not.toHaveBeenCalled()
    expect(native.destroy).toHaveBeenCalledOnce()
  })
  it('waits for an in-flight project write before deciding whether to confirm discard', async () => {
    let dirty: object | null = null
    let release!: () => void
    const prepare = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const resume = vi.fn()
    const clear = vi.fn().mockResolvedValue(true)
    native.confirm.mockResolvedValueOnce(false)
    await guardClose(() => dirty, clear, undefined, undefined, { prepare, resume })
    const closing = requestClose()
    await requestClose()
    expect(prepare).toHaveBeenCalledOnce()
    expect(clear).not.toHaveBeenCalled()
    expect(native.destroy).not.toHaveBeenCalled()
    dirty = revision // The file just changed to an older snapshot while the editor was clean.
    release()
    await closing
    expect(native.confirm).toHaveBeenCalledOnce()
    expect(clear).not.toHaveBeenCalled()
    expect(resume).toHaveBeenCalledOnce()
  })
  it('skips discard when the pending write catches up and resumes on failed cleanup', async () => {
    let dirty: object | null = revision
    const resume = vi.fn()
    const clear = vi.fn().mockResolvedValue(false)
    await guardClose(() => dirty, clear, undefined, undefined, {
      prepare: async () => {
        dirty = null
      },
      resume,
    })
    await requestClose()
    expect(native.confirm).not.toHaveBeenCalled()
    expect(clear).toHaveBeenCalledWith(false)
    expect(resume).toHaveBeenCalledOnce()
    expect(native.destroy).not.toHaveBeenCalled()
  })
  it('does not prompt or discard during an export, and allows a fresh request afterwards', async () => {
    const clear = vi.fn().mockResolvedValue(true)
    let exporting = true
    await guardClose(
      () => revision,
      clear,
      undefined,
      () => !exporting,
    )
    await requestClose()
    expect(native.confirm).not.toHaveBeenCalled()
    expect(clear).not.toHaveBeenCalled()
    expect(native.destroy).not.toHaveBeenCalled()
    exporting = false
    native.confirm.mockResolvedValueOnce(true)
    await requestClose()
    expect(clear).toHaveBeenCalledWith(true)
    expect(native.destroy).toHaveBeenCalledOnce()
  })
  it('suppresses repeated requests while prompting and allows retry after cancellation', async () => {
    await guardClose(() => revision)
    native.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await Promise.all([requestClose(), requestClose()])
    expect(native.confirm).toHaveBeenCalledOnce()
    expect(native.destroy).not.toHaveBeenCalled()
    await requestClose()
    expect(native.confirm).toHaveBeenCalledTimes(2)
    expect(native.destroy).toHaveBeenCalledOnce()
  })
  it('explains draft loss and skips the close hook when the user cancels', async () => {
    const beforeClose = vi.fn()
    const onError = vi.fn()
    native.confirm.mockResolvedValueOnce(false)
    await guardClose(() => revision, beforeClose, onError)
    await requestClose()
    expect(native.confirm).toHaveBeenCalledWith(
      expect.stringMatching(/丢弃.*修改.*本地草稿.*不影响已保存的项目/),
      expect.objectContaining({ okLabel: '丢弃并退出', cancelLabel: '继续编辑' }),
    )
    expect(beforeClose).not.toHaveBeenCalled()
    expect(native.destroy).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })
  it('does not apply an old discard confirmation to a newer revision', async () => {
    let current = revision
    const beforeClose = vi.fn().mockResolvedValue(true)
    const onError = vi.fn()
    native.confirm.mockResolvedValue(true)
    await guardClose(() => current, beforeClose, onError)
    const closing = requestClose()
    current = {}
    await closing
    expect(beforeClose).not.toHaveBeenCalled()
    expect(native.destroy).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('项目已更改') }),
    )
    await requestClose()
    expect(native.confirm).toHaveBeenCalledTimes(2)
    expect(native.destroy).toHaveBeenCalledOnce()
  })
  it('keeps the window open if the document changes during cleanup', async () => {
    let current: object | null = null
    const onError = vi.fn()
    await guardClose(
      () => current,
      async () => {
        current = revision
        return true
      },
      onError,
    )
    await requestClose()
    expect(native.destroy).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledOnce()
  })
  it.each([false, true])('blocks reentry while waiting (dirty=%s)', async (dirty) => {
    let finish!: (allowed: boolean) => void
    const decision = new Promise<boolean>((resolve) => {
      finish = resolve
    })
    const beforeClose = vi.fn().mockReturnValueOnce(decision).mockResolvedValueOnce(true)
    const onError = vi.fn()
    let currentDirty = dirty
    native.confirm.mockResolvedValueOnce(true)
    await guardClose(() => (currentDirty ? revision : null), beforeClose, onError)
    const closing = requestClose()
    await vi.waitFor(() => expect(beforeClose).toHaveBeenCalledWith(dirty))
    await requestClose()
    expect(beforeClose).toHaveBeenCalledOnce()
    expect(native.confirm).toHaveBeenCalledTimes(dirty ? 1 : 0)
    expect(native.destroy).not.toHaveBeenCalled()
    finish(false)
    await closing
    expect(native.destroy).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()

    currentDirty = !dirty
    await requestClose()
    expect(native.confirm).toHaveBeenCalledOnce()
    expect(beforeClose).toHaveBeenNthCalledWith(2, currentDirty)
    expect(native.destroy).toHaveBeenCalledOnce()
  })
  it('prevents closing on a rejected discard, reports the error and allows retry', async () => {
    const error = new Error('草稿清理失败')
    const beforeClose = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(true)
    const onError = vi.fn()
    native.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(true)
    await guardClose(() => revision, beforeClose, onError)
    await requestClose()
    expect(native.destroy).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(error)
    await requestClose()
    expect(beforeClose).toHaveBeenNthCalledWith(2, true)
    expect(native.destroy).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledOnce()
  })
  it('blocks reentry through destroy and reports a failure so the caller can unlock and retry', async () => {
    let failDestroy!: (error: Error) => void
    const destroying = new Promise<void>((_resolve, reject) => {
      failDestroy = reject
    })
    native.destroy.mockReturnValueOnce(destroying)
    native.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(true)
    let busy = false
    const beforeClose = vi.fn(async () => {
      if (busy) return false
      busy = true
      return true
    })
    const onError = vi.fn<(error: unknown) => void>(() => {
      busy = false
    })
    await guardClose(() => revision, beforeClose, onError)
    const closing = requestClose()
    await vi.waitFor(() => expect(native.destroy).toHaveBeenCalledOnce())
    expect(busy).toBe(true)
    await requestClose()
    expect(native.confirm).toHaveBeenCalledOnce()
    expect(beforeClose).toHaveBeenCalledOnce()
    expect(native.destroy).toHaveBeenCalledOnce()
    expect(onError).not.toHaveBeenCalled()

    const error = new Error('窗口销毁失败')
    failDestroy(error)
    await closing
    expect(onError).toHaveBeenCalledWith(error)
    expect(busy).toBe(false)
    await requestClose()
    expect(native.confirm).toHaveBeenCalledTimes(2)
    expect(beforeClose).toHaveBeenCalledTimes(2)
    expect(native.destroy).toHaveBeenCalledTimes(2)
    expect(onError).toHaveBeenCalledOnce()
  })
  it('validates the count before reading native images and allows cancellation', async () => {
    native.open.mockResolvedValueOnce(null).mockResolvedValueOnce(['one.png'])
    const validate = vi.fn(() => {
      throw Error('至少两张')
    })
    await expect(pickImages(validate)).resolves.toEqual([])
    expect(validate).not.toHaveBeenCalled()
    await expect(pickImages(validate)).rejects.toThrow('至少两张')
    expect(validate).toHaveBeenCalledWith(1)
    expect(native.stat).not.toHaveBeenCalled()
    expect(native.readFile).not.toHaveBeenCalled()
  })
  it('checks optional generator budgets before each read and again if a file grew', async () => {
    const check = (total: number) => {
      if (total > 5) throw Error('合计超限')
    }
    native.open.mockResolvedValueOnce(['a.png', 'b.png']).mockResolvedValueOnce(['b.png'])
    native.stat.mockResolvedValue({ size: 3, isFile: true })
    native.readFile
      .mockResolvedValueOnce(new Uint8Array(3))
      .mockResolvedValueOnce(new Uint8Array(6))
    await expect(pickImages(undefined, undefined, check)).rejects.toThrow('合计超限')
    expect(native.readFile).toHaveBeenCalledTimes(1)
    await expect(pickImages(undefined, undefined, check)).rejects.toThrow('合计超限')
    expect(native.readFile).toHaveBeenCalledTimes(2)
  })
  it('rejects an empty native file before reading', async () => {
    native.open.mockResolvedValueOnce(['photo.jpg'])
    native.stat.mockResolvedValueOnce({ size: 0, isFile: true })
    await expect(pickImages()).rejects.toThrow('文件为空')
    expect(native.readFile).not.toHaveBeenCalled()
  })
  it.each(['png', 'jpeg', 'webp'] as const)(
    'sends only %s bytes and respects cancellation',
    async (format) => {
      native.invoke.mockResolvedValueOnce(false)
      const data = new Uint8Array([0, 255, 1, 128])
      expect(await saveImage(new Blob([data], { type: `image/${format}` }), format)).toBe(false)
      expect(native.invoke).toHaveBeenCalledWith(`save_${format}`, data)
    },
  )
  it('stops empty or mismatched data before opening a save dialog', async () => {
    await expect(saveImage(new Blob([], { type: 'image/jpeg' }), 'jpeg')).rejects.toThrow(/格式/)
    await expect(saveImage(new Blob(['png'], { type: 'image/png' }), 'webp')).rejects.toThrow(
      /格式/,
    )
    expect(native.invoke).not.toHaveBeenCalled()
  })
})

describe('Tauri drop bridge', () => {
  it('only reads completed drops in order and returns native cleanup', async () => {
    const cleanup = vi.fn(),
      load = vi.fn<(read: () => Promise<File[]>) => void>()
    native.onDragDropEvent.mockResolvedValueOnce(cleanup)
    native.stat.mockResolvedValue({ isFile: true, size: 1 })
    native.readFile.mockResolvedValue(new Uint8Array([42]))
    const detach = await listenDrop(load)
    const callback = native.onDragDropEvent.mock.calls[0][0]
    const paths = ['D:\\相册\\照片.PNG', 'D:/images/b.jpg']
    callback({ payload: { type: 'enter', paths } })
    expect(load).not.toHaveBeenCalled()
    callback({ payload: { type: 'drop', paths } })
    expect(load).toHaveBeenCalledOnce()
    expect(native.stat).not.toHaveBeenCalled()
    const files = await load.mock.calls[0][0]()
    expect(files.map((file) => [file.name, file.type])).toEqual([
      ['照片.PNG', 'image/png'],
      ['b.jpg', 'image/jpeg'],
    ])
    detach()
    expect(cleanup).toHaveBeenCalledOnce()
  })
  it('drops received while blocked cannot start I/O or import after unlocking', async () => {
    let blocked = true
    const imported = vi.fn()
    await listenDrop((read) => {
      if (!blocked) void read().then(imported)
    })
    native.onDragDropEvent.mock.calls[0][0]({ payload: { type: 'drop', paths: ['late.png'] } })
    blocked = false
    await Promise.resolve()
    expect(native.stat).not.toHaveBeenCalled()
    expect(native.readFile).not.toHaveBeenCalled()
    expect(imported).not.toHaveBeenCalled()
  })
  it('propagates access errors to the active import job before reading files', async () => {
    const load = vi.fn<(read: () => Promise<File[]>) => void>()
    const error = Error('access denied')
    native.stat.mockRejectedValueOnce(error)
    await listenDrop(load)
    native.onDragDropEvent.mock.calls[0][0]({ payload: { type: 'drop', paths: ['private.png'] } })
    await expect(load.mock.calls[0][0]()).rejects.toBe(error)
    expect(native.readFile).not.toHaveBeenCalled()
  })
})

it('does not read further images when a mosaic picker is cancelled mid-read', async () => {
  const controller = new AbortController()
  native.open.mockResolvedValueOnce(['a.png', 'b.png'])
  native.stat.mockResolvedValueOnce({ size: 1, isFile: true })
  native.readFile.mockImplementationOnce(async () => {
    controller.abort()
    return new Uint8Array([1])
  })
  await expect(pickImages(undefined, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  })
  expect(native.stat).toHaveBeenCalledTimes(1)
  expect(native.readFile).toHaveBeenCalledTimes(1)
})

it('protects standalone native PNG saves from close and blocks new writes during close', async () => {
  let release!: () => void
  const pending = new Promise<boolean>((resolve) => {
    release = () => resolve(true)
  })
  native.invoke.mockReturnValueOnce(pending)
  const png = new Blob(['png'], { type: 'image/png' })
  const before = vi.fn(async () => {
    await expect(saveImage(png, 'png')).rejects.toThrow('正在关闭')
    return true
  })
  await guardClose(() => null, before)
  const saving = saveImage(png, 'png')
  await requestClose()
  expect(before).not.toHaveBeenCalled()
  expect(native.destroy).not.toHaveBeenCalled()
  release()
  await saving
  await requestClose()
  expect(native.invoke).toHaveBeenCalledTimes(1)
  expect(native.destroy).toHaveBeenCalledOnce()
})
