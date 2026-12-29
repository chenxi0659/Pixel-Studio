import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import { expect, it } from 'vitest'
import { fitPresetBackground } from '../src/core/preset'
import type { PresetWindow, ProjectV3 } from '../src/model'
import { decodeArchive } from '../src/project/archive'
import { parseManifest } from '../src/project/manifest'
import { packProject } from '../src/project/pack'
import { validateProject } from '../src/project/schema'

const bytes = Uint8Array.from(PNG.sync.write(new PNG({ width: 1, height: 1 })))
const assetId = createHash('sha256').update(bytes).digest('hex')
const file = new File([bytes], '背景.png', { type: 'image/png' })
const files = [{ id: assetId, file }]
const frame = { left: 0, top: 0, right: 200, bottom: 100 }
const picture = {
  id: 'bg',
  name: '背景',
  assetId,
  x: 100,
  y: 50,
  width: 200,
  height: 100,
  rotation: 0,
  opacity: 1,
  visible: true,
}

function scene(change: Partial<PresetWindow['image']>): ProjectV3 {
  const windows = [0, 1].map((i) => ({
    id: `slot-${i}`,
    frame: { ...frame, left: 100 * i, right: 100 * i + 100 },
    image: { ...picture, id: `photo-${i}`, width: 100, x: 50 + 100 * i },
  }))
  return {
    version: 3,
    width: 400,
    height: 200,
    layers: [
      {
        id: 'parent',
        name: '双窗',
        x: 200,
        y: 100,
        width: 400,
        height: 200,
        rotation: 0,
        opacity: 1,
        visible: true,
        preset: {
          x: 0,
          y: 0,
          scale: 2,
          backgroundFrame: frame,
          background: { kind: 'image', image: { ...picture, ...change } },
          windows,
        },
      },
    ],
  }
}

const invalid: [string, Partial<PresetWindow['image']>][] = [
  ['infinite cover scale', { width: Number.MIN_VALUE }],
  ['finite scale but overflowing fitted height', { width: 1e-300, height: 1e9 }],
  ['fitted width outside the Canvas float range', { height: 1e-50 }],
  ['overflowing source width', { crop: { x: 0.5, y: 0, width: Number.MIN_VALUE, height: 1 } }],
  ['unrenderable source height', { crop: { x: 0, y: 0.5, width: 1, height: 1e-50 } }],
]

it.each(invalid)('rejects a V3 picture background with %s before rendering', async (_, change) => {
  const project = scene(change)
  const manifest = {
    format: 'pixel-studio',
    formatVersion: 3,
    project,
    assets: [{ id: assetId, name: file.name, mime: file.type, size: file.size }],
  }
  expect(() => validateProject(project)).toThrow()
  expect(() => parseManifest(new TextEncoder().encode(JSON.stringify(manifest)))).toThrow()
  await expect(packProject({ project, files })).rejects.toThrow()
})

it.each([128, 1e-50])('keeps a cropped, rotated background of width %s', async (unit) => {
  const project = scene({
    width: unit,
    height: 2 * unit,
    rotation: 90,
    flipX: true,
    crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
    decoration: { radius: 6, borderWidth: 2 },
  })
  const archive = decodeArchive(await packProject({ project, files }))
  const opened = parseManifest(archive.get('project.json')!).project
  expect(opened).toEqual(project)
  const preset = opened.layers[0].preset!
  if (preset.background.kind !== 'image') throw Error('未保留图片背景')
  const fitted = fitPresetBackground(preset, preset.background.image)
  expect(fitted).toMatchObject({ x: 100, y: 50 })
  expect(fitted.width).toBeCloseTo(100, 8)
  expect(fitted.height).toBeCloseTo(200, 8)
})
