import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import { afterEach, expect, it, vi } from 'vitest'
import { collect, getAsset } from '../src/assets'
import { useEditor } from '../src/core/store'
import type { Layer } from '../src/model'
import { encodeProject, prepareProject } from '../src/project'
import { encodeArchive } from '../src/project/archive'

const get = useEditor.getState

function png(name: string, blue: number) {
  const image = new PNG({ width: 16, height: 12 })
  image.data.fill(Buffer.from([10, 20, blue, 255]))
  const bytes = PNG.sync.write(image)
  const id = createHash('sha256').update(bytes).digest('hex')
  return { bytes, meta: { id, name, mime: 'image/png', size: bytes.length } }
}

const sources = [png('合照.png', 30), png('风景.png', 180)]

function clear() {
  get().reset()
  collect(new Set())
}

afterEach(() => {
  clear()
  vi.unstubAllGlobals()
})

async function open(bytes: Uint8Array, version: number) {
  const opened = await prepareProject(bytes, 'editor')
  opened.publishAssets()
  expect(opened.formatVersion).toBe(version)
  get().loadProject(opened.project)
  return get().project
}

function checkPhoto(layer: Layer, source: Layer) {
  const { x, y, width, height, rotation } = layer
  expect(layer).toEqual({ ...source, x, y, width, height, rotation })
}

it.each([1, 2])('rearranges V%i photos and reopens their edits as V2', async (version) => {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 16
      naturalHeight = 12
      async decode() {}
    },
  )
  const photo: Layer = {
    id: 'a',
    name: '合照',
    assetId: sources[0].meta.id,
    x: 100,
    y: 80,
    width: 160,
    height: 120,
    rotation: 0,
    visible: true,
    opacity: 0.75,
  }
  const edited: Layer = {
    ...photo,
    crop: { x: 0.1, y: 0.2, width: 0.7, height: 0.6 },
    mask: 'diamond',
    innerZoom: 1.4,
    flipY: true,
    adjustments: { temperature: -12, sharpness: 18 },
    decoration: { radius: 8, padding: 4, borderWidth: 2, background: 'gradient' },
    redactions: [
      {
        id: 'cover',
        kind: 'rect',
        rect: { x: 0.2, y: 0.3, width: 0.3, height: 0.2 },
        effect: 'solid',
        color: '#123456',
        strength: 12,
        brushSize: 8,
        ...(version === 2 && { layerState: { hidden: true, locked: true } as const }),
      },
    ],
  }
  const copy = { ...photo, id: 'copy', visible: false }
  const other = { ...photo, id: 'b', name: '风景', assetId: sources[1].meta.id }
  const project = { version, width: 800, height: 600, layers: [edited, copy, other] }

  // Build legacy manifests directly: the current writer would upgrade V1 before opening it.
  const manifest = {
    format: 'pixel-studio',
    formatVersion: version,
    ...(version === 2 && { redactionLayers: 1 }),
    project,
    assets: sources.map(({ meta }) => meta),
  }
  const entries = new Map(sources.map(({ meta, bytes }) => [`assets/${meta.id}`, bytes]))
  entries.set('project.json', Buffer.from(JSON.stringify(manifest)))
  expect(await open(encodeArchive(entries), version)).toEqual({ ...project, version: 2 })
  get().selectMany(['a', 'b'])
  expect(get().rearrangeArt({ mode: 'focus', tilt: 15, spread: 60, seed: 0 })).toBe(true)
  const result = get().project
  const saved = await encodeProject(result)
  clear()

  const reopened = await open(saved, 2)
  expect(reopened).toEqual(result)
  // This seed reverses the two photos, including the first-use order of their assets.
  expect(reopened.layers).toHaveLength(3)
  checkPhoto(reopened.layers[0], other)
  expect(reopened.layers[1]).toEqual(copy)
  checkPhoto(reopened.layers[2], edited)
  for (const { meta, bytes } of sources) {
    const { file } = getAsset(meta.id)
    expect(file.name).toBe(meta.name)
    expect(Buffer.from(await file.arrayBuffer())).toEqual(bytes)
  }
})
