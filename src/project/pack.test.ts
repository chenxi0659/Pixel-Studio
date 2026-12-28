import { PNG } from 'pngjs'
import { afterEach, expect, it, vi } from 'vitest'
import { collect, getAsset, importLayer } from '../assets'
import type { Project } from '../model'
import { captureProject, prepareProject } from './index'
import { packProject, prepareManifest } from './pack'

afterEach(() => {
  collect(new Set())
  vi.unstubAllGlobals()
})

it('rejects an oversized combined project before reading any image data', () => {
  const project: Project = { version: 1, width: 16, height: 16, layers: [] }
  const files = Array.from({ length: 4 }, (_, index) => ({
    id: String(index).repeat(64),
    file: Object.defineProperty(new File([], '合成.png'), 'size', { value: 64 * 1024 * 1024 - 1 }),
  }))
  expect(() => prepareManifest({ project, files: files.slice(0, 3) })).not.toThrow()
  expect(() => prepareManifest({ project, files })).toThrow('256 MiB')
})

it.each(['合成.png', '', '../路径.png'])(
  'keeps original bytes recoverable after releasing the source image (%s)',
  async (name) => {
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1
        naturalHeight = 1
        async decode() {}
      },
    )
    const pixels = new PNG({ width: 1, height: 1 })
    pixels.data.set([24, 53, 72, 255])
    const bytes = Uint8Array.from(PNG.sync.write(pixels))
    const file = new File([bytes], name, { type: 'image/png' })
    const project: Project = { version: 1, width: 16, height: 16, layers: [] }
    const layer = await importLayer(file, project, 0)
    const snapshot = captureProject({ ...project, layers: [layer, { ...layer, id: 'copy' }] })
    expect(snapshot.files).toHaveLength(1)
    const packing = packProject(snapshot)
    collect(new Set())
    expect(() => getAsset(layer.assetId!)).toThrow('找不到图片素材')
    const restored = await prepareProject(await packing)
    expect(restored.project).toEqual(snapshot.project)
    restored.publishAssets()
    const original = getAsset(layer.assetId!).file
    expect(original.name).toBe(name === '合成.png' ? name : '未命名图片')
    expect(layer.name).toBe(original.name)
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(bytes)
  },
)
