import { describe, expect, it, vi } from 'vitest'
import { collectAssetIds } from '../src/core/references'
import type { Layer, PresetWindow, Project, ProjectV3, Redaction } from '../src/model'
import { encodeArchive, MAX_ARCHIVE_BYTES, MAX_MANIFEST_BYTES } from '../src/project/archive'
import { checkEdit, warmProject } from '../src/project/budget'
import { measureManifest, type ProjectSnapshot } from '../src/project/pack'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

type Picture = PresetWindow['image']
type Target = 'window' | 'background'
const [shared, b, c, replacement, excess] = ['a', 'b', 'c', 'd', 'e'].map((s) => s.repeat(64))
const maxFile = 64 * 1024 * 1024
const box = {
  name: '',
  x: 100,
  y: 50,
  width: 200,
  height: 100,
  rotation: 0,
  opacity: 1,
  visible: true,
}
const picture = (id: string, assetId = shared): Picture => ({ ...box, id, assetId })
const board = (...layers: Layer[]): ProjectV3 => ({ version: 3, width: 200, height: 100, layers })

function mask(
  id: string,
  right: Partial<Picture> = {},
  background: Partial<Picture> | null = {},
): Layer {
  return {
    ...box,
    id,
    preset: {
      x: 0,
      y: 0,
      scale: 1,
      backgroundFrame: { left: 0, top: 0, right: 200, bottom: 100 },
      background: background
        ? { kind: 'image', image: { ...picture(`${id}-bg`), ...background } }
        : { kind: 'transparent' },
      windows: [
        {
          id: 'left',
          frame: { left: 0, top: 0, right: 100, bottom: 100 },
          image: { ...picture(`${id}-left`), x: 50, width: 100 },
        },
        {
          id: 'right',
          frame: { left: 100, top: 0, right: 200, bottom: 100 },
          image: { ...picture(`${id}-right`), x: 150, width: 100, ...right },
        },
      ],
    },
  }
}

// Keep every other top-level reference stable so a layer-only delta would skip those owners.
function revisions(target: Target, ...others: Layer[]) {
  return (patch: Partial<Picture>) =>
    board(...others, target === 'window' ? mask('p', patch) : mask('p', {}, patch))
}

function captureWith(sizes = new Map<string, number>()) {
  return (project: Project): ProjectSnapshot => ({
    project,
    files: Array.from(collectAssetIds(project.layers), (id) => ({
      id,
      file: Object.defineProperty(new File([], '原图.png', { type: 'image/png' }), 'size', {
        value: sizes.get(id) ?? 1,
      }),
    })),
  })
}
const capture = captureWith()

const cover: Redaction = {
  id: 'r',
  kind: 'rect',
  rect: { x: 0, y: 0, width: 1, height: 1 },
  effect: 'solid',
  color: '#111111',
  strength: 16,
  brushSize: 40,
}
const flagBytes = Buffer.byteLength(',"redactionLayers":1,"layerState":{"hidden":true}')

function atManifestLimit(target: Target) {
  const pad = picture('pad')
  const initial = revisions(target, pad)({ redactions: [cover] })
  const { manifest } = measureManifest(capture(initial))
  expect(JSON.parse(new TextDecoder().decode(manifest))).not.toHaveProperty('redactionLayers')
  const name = 'x'.repeat(MAX_MANIFEST_BYTES - manifest.byteLength - flagBytes)
  const revise = revisions(target, { ...pad, name })
  return (hidden: boolean, extra = 0) =>
    revise({
      name: 'x'.repeat(extra),
      redactions: [hidden ? { ...cover, layerState: { hidden: true } } : cover],
    })
}

describe.each(['window', 'background'] as const)(
  'V3 edits to one %s image after warm-up',
  (target) => {
    it('accepts an original larger than 64 MiB within the project budget', () => {
      const snapshot = captureWith(
        new Map([
          [replacement, maxFile],
          [excess, maxFile + 1],
        ]),
      )
      const revise = revisions(target)
      const base = revise({})
      const exact = revise({ assetId: replacement })
      const over = revise({ assetId: excess })
      warmProject(snapshot(base))
      checkEdit(base, exact, snapshot)
      expect(() => checkEdit(exact, over, snapshot)).not.toThrow()
    })

    it('counts shared originals once and rejects a one-byte ZIP overflow with unchanged JSON size', () => {
      const revise = revisions(target, picture('b', b), picture('c', c))
      const base = revise({})
      const exact = revise({ assetId: replacement })
      const over = revise({ assetId: excess })
      const ids = [shared, b, c, replacement]
      const part = 1024 ** 3
      const sizes = new Map(ids.map((id) => [id, part]))
      const snapshot = captureWith(sizes)
      // Measure STORE overhead with one-byte stand-ins. The final sizes still have ten digits.
      const entries = new Map<string, Uint8Array>(
        ids.map((id) => [`assets/${id}`, new Uint8Array(1)]),
      )
      entries.set('project.json', measureManifest(snapshot(exact)).manifest)
      const overhead = encodeArchive(entries).byteLength - ids.length
      const finalSize = MAX_ARCHIVE_BYTES - 3 * part - overhead
      sizes.set(replacement, finalSize)
      sizes.set(excess, finalSize + 1)
      const limit = measureManifest(snapshot(exact)).size
      expect(limit.archiveBytes).toBe(MAX_ARCHIVE_BYTES)
      expect(measureManifest(snapshot(over)).size).toEqual({
        ...limit,
        archiveBytes: MAX_ARCHIVE_BYTES + 1,
      })
      warmProject(snapshot(base))
      checkEdit(base, exact, snapshot)
      expect(() => checkEdit(exact, over, snapshot)).toThrow('ZIP32')
    })

    it('accepts a newly distinct original after 1,025 assets plus project.json', () => {
      const others = Array.from({ length: 1024 }, (_, i) =>
        picture(`i${i}`, i.toString(16).padStart(64, '0')),
      )
      const revise = revisions(target, ...others)
      const exact = revise({})
      expect(capture(exact).files).toHaveLength(1025)
      warmProject(capture(exact))
      expect(() => checkEdit(exact, revise({ assetId: replacement }), capture)).not.toThrow()
    })

    it('charges the first hidden cover for both its local state and the manifest marker', () => {
      const revise = atManifestLimit(target)
      const base = revise(false, 1)
      expect(warmProject(capture(base)).manifestBytes).toBe(MAX_MANIFEST_BYTES - flagBytes + 1)
      expect(() => checkEdit(base, revise(true, 1), capture)).toThrow('清单条目大小')
      const exact = revise(true)
      checkEdit(base, exact, capture)
      const { manifest } = measureManifest(capture(exact))
      expect(manifest.byteLength).toBe(MAX_MANIFEST_BYTES)
      expect(JSON.parse(new TextDecoder().decode(manifest))).toMatchObject({
        formatVersion: 3,
        project: { version: 3 },
        redactionLayers: 1,
      })
    })

    it('reclaims the entire marker on removal of the last state at exactly 4 MiB', () => {
      const revise = atManifestLimit(target)
      const base = revise(true)
      expect(warmProject(capture(base)).manifestBytes).toBe(MAX_MANIFEST_BYTES)
      const exact = revise(false, flagBytes)
      expect(measureManifest(capture(exact)).size.manifestBytes).toBe(MAX_MANIFEST_BYTES)
      checkEdit(base, exact, capture)
      expect(() => checkEdit(base, revise(false, flagBytes + 1), capture)).toThrow('清单条目大小')
    })

    it('checks image IDs against unchanged top-level layers and the other mask’s images', () => {
      const revise = revisions(target, picture('top'), mask('peer'))
      const base = revise({})
      warmProject(capture(base))
      checkEdit(base, revise({ id: 'fresh' }), capture)
      for (const id of ['top', 'peer', 'peer-left', 'peer-bg']) {
        expect(() => checkEdit(base, revise({ id }), capture), id).toThrow('重复图层')
      }
    })
  },
)

it('counts parents, windows and image backgrounds toward 10,000 even with unchanged top-level count', () => {
  // 9,993 standalone images + 2 parents + 4 children + 1 image background.
  const others = Array.from({ length: 9993 }, (_, i) => picture(`i${i}`))
  const peer = mask('peer')
  const base = board(...others, peer, mask('p', {}, null))
  const withBackground = mask('p')
  const over = board(...others, peer, withBackground)
  const exact = board(...others.slice(1), peer, withBackground)
  expect(warmProject(capture(base)).manifestBytes).toBeLessThan(MAX_MANIFEST_BYTES)
  expect(() => checkEdit(base, over, capture)).toThrow(/图层数量超限|10,000/)
  checkEdit(base, exact, capture)
  expect(() => checkEdit(exact, over, capture)).toThrow(/图层数量超限|10,000/)
})
