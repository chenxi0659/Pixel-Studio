import { describe, expect, it } from 'vitest'
import { defaultAnnotation, makeAnnotation } from '../annotation'
import { defaultMarker, makeMarker } from '../marker'
import type { Layer, Project } from '../model'
import { createTextLayer } from '../text'
import { CURRENT_FORMAT_VERSION, LEGACY_FORMAT_VERSION, parseManifest } from './manifest'
import { migrateProject } from './schema'

const firstAsset = 'a'.repeat(64)
const secondAsset = 'b'.repeat(64)

function image(id: string, assetId: string, groupId?: string): Layer {
  return {
    id,
    name: '同名图层',
    assetId,
    groupId,
    x: 40,
    y: 30,
    width: 20,
    height: 20,
    rotation: 0,
    opacity: 1,
    visible: true,
    redactions: [
      {
        id: 'shared-region',
        kind: 'rect',
        rect: { x: 0.1, y: 0.1, width: 0.3, height: 0.2 },
        effect: 'solid',
        color: '#111111',
        strength: 10,
        brushSize: 20,
      },
    ],
  }
}

const legacy: Project = {
  version: 1,
  width: 640,
  height: 480,
  layers: [
    image('image-a', firstAsset, 'same-group'),
    image('image-b', secondAsset, 'same-group'),
    { ...image('image-c', firstAsset), name: '同名图层', locked: true, visible: false },
    createTextLayer(1, 150, 70),
    makeMarker(defaultMarker, 8, { x: 220, y: 120 }),
    makeAnnotation(defaultAnnotation, { x: 40, y: 30 }, { x: 80, y: 40 }, false)!,
  ],
}

const assets = [
  { id: firstAsset, name: 'a.png', mime: 'image/png', size: 3 },
  { id: secondAsset, name: 'b.png', mime: 'image/png', size: 4 },
]

function bytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value))
}

describe('versioned project manifest', () => {
  it('migrates a V1 mixed-layer document without changing relationships or payloads', () => {
    const migrated = migrateProject(legacy)
    expect(migrated.version).toBe(2)
    expect(migrated.layers).toEqual(legacy.layers)
    expect(migrated.layers.filter((layer) => layer.name === '同名图层')).toHaveLength(3)
    expect(migrated.layers.filter((layer) => layer.groupId === 'same-group')).toHaveLength(2)
    expect(migrated.layers.flatMap((layer) => layer.redactions?.map((r) => r.id) ?? [])).toEqual([
      'shared-region',
      'shared-region',
      'shared-region',
    ])
  })

  it.each([
    [LEGACY_FORMAT_VERSION, legacy.version],
    [CURRENT_FORMAT_VERSION, 2],
  ] as const)('reads format %i with its matching document version', (formatVersion, version) => {
    const project = { ...legacy, version } as Project
    const parsed = parseManifest(bytes({ format: 'pixel-studio', formatVersion, project, assets }))
    expect(parsed.formatVersion).toBe(formatVersion)
    expect(parsed.project.version).toBe(2)
    expect(parsed.assets.size).toBe(2)
  })

  it.each([
    { formatVersion: CURRENT_FORMAT_VERSION, project: legacy },
    { formatVersion: LEGACY_FORMAT_VERSION, project: { ...legacy, version: 2 } },
    { formatVersion: CURRENT_FORMAT_VERSION, project: { ...legacy, version: 3 } },
    { formatVersion: 3, project: { ...legacy, version: 2 } },
  ])('rejects a package/document version mismatch', ({ formatVersion, project }) => {
    expect(() =>
      parseManifest(bytes({ format: 'pixel-studio', formatVersion, project, assets })),
    ).toThrow('版本不匹配')
  })

  it('rejects unknown document and package versions before reading assets', () => {
    expect(() =>
      parseManifest(bytes({ format: 'pixel-studio', formatVersion: 4, project: legacy, assets })),
    ).toThrow('不支持此项目文件格式或版本')
    expect(() => migrateProject({ ...legacy, version: 4 })).toThrow('不支持此项目文档版本')
  })
})
