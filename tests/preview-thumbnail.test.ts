import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { observeThumbnail, releaseThumbnail } from '../src/assets/preview'

type Entry = { target: HTMLImageElement; isIntersecting: boolean }
let notify: (entries: Entry[]) => void
const draw = vi.fn()
const encode = vi.fn<() => Promise<Blob>>()
const create = vi.fn(() => 'blob:small')
const revoke = vi.fn()

function row() {
  return {
    src: '',
    removeAttribute(key: string) {
      if (key === 'src') this.src = ''
    },
  } as HTMLImageElement
}
function image(naturalWidth = 3840, naturalHeight = 2160) {
  return { naturalWidth, naturalHeight, src: 'blob:original' } as HTMLImageElement
}
function visible(target: HTMLImageElement, isIntersecting = true) {
  notify([{ target, isIntersecting }])
}

beforeEach(() => {
  vi.clearAllMocks()
  encode.mockResolvedValue(new Blob(['thumbnail']))
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(fn: typeof notify) {
        notify = fn
      }
      observe = vi.fn()
      unobserve = vi.fn()
    },
  )
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return { drawImage: draw, isContextLost: () => false }
      }
      convertToBlob = encode
    },
  )
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke })
})

afterEach(() => vi.unstubAllGlobals())

it('encodes one small preview only for visible rows and frees it after the last viewer', async () => {
  const source = image()
  const a = row(),
    b = row()
  const detachA = observeThumbnail(source, a)
  const detachB = observeThumbnail(source, b)
  expect(draw).not.toHaveBeenCalled()
  visible(a)
  visible(b)
  expect(draw).toHaveBeenCalledExactlyOnceWith(source, 0, 0, 72, 41)
  await vi.waitFor(() => expect(a.src).toBe('blob:small'))
  expect(b.src).toBe(a.src)
  expect(create).toHaveBeenCalledTimes(1)
  visible(a, false)
  expect(a.src).toBe('')
  expect(revoke).not.toHaveBeenCalled()
  detachB()
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:small')
  detachA()
  expect(source.src).toBe('blob:original')
})

it('ignores late encoders when a shield replaces the picture or the asset is collected', async () => {
  const source = image(1, 8000),
    target = row()
  const release = observeThumbnail(source, target)
  visible(target)
  expect(draw).toHaveBeenCalledExactlyOnceWith(source, 0, 0, 1, 72)
  release()
  visible(target)
  expect(draw).toHaveBeenCalledTimes(1)
  const detach = observeThumbnail(source, target)
  visible(target)
  releaseThumbnail(source)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(create).not.toHaveBeenCalled()
  expect(target.src).toBe('')
  detach()
})

it('does not upscale small inputs or fall back to the original URL after an error', async () => {
  const source = image(16, 8),
    target = row()
  encode.mockRejectedValueOnce(Error('encoder unavailable'))
  const detach = observeThumbnail(source, target)
  visible(target)
  expect(draw).toHaveBeenCalledExactlyOnceWith(source, 0, 0, 16, 8)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(target.src).toBe('')
  expect(create).not.toHaveBeenCalled()
  visible(target, false)
  visible(target)
  await vi.waitFor(() => expect(target.src).toBe('blob:small'))
  releaseThumbnail(source)
  expect(target.src).toBe('')
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:small')
  detach()
})
