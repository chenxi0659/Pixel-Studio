import { expect, it, onTestFinished, vi } from 'vitest'
import { draftProject, useEditor } from '../src/core/store'
import type { Layer, Project } from '../src/model'
import { captureProject, encodeProject, prepareProject } from '../src/project'
import {
  decodeArchive,
  encodeArchive,
  MAX_ARCHIVE_BYTES,
  MAX_MANIFEST_BYTES,
} from '../src/project/archive'
import { checkEdit, warmProject } from '../src/project/budget'
import { packProject, prepareManifest, type ProjectSnapshot } from '../src/project/pack'
import { createTextLayer } from '../src/text'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const original = 'd'.repeat(64)
const larger = 'e'.repeat(64)

// Four distinct originals. Replacing d with e changes only the payload size, by one byte.
function snapshot(project: Project): ProjectSnapshot {
  const files = project.layers.flatMap(({ assetId: id }) => {
    if (!id) return []
    const size = 1024 ** 3 - (id === original ? 8192 : id === larger ? 8191 : 0)
    const file = Object.defineProperty(new File([], '图📷.png'), 'size', { value: size })
    return [{ id, file }]
  })
  return { project, files }
}

// Measure real STORE headers and directory with one-byte stand-ins for the image bodies.
function zipBytes(project: Project) {
  const captured = snapshot(project)
  const entries = new Map<string, Uint8Array>([['project.json', prepareManifest(captured)]])
  let omitted = 0
  for (const { id, file } of captured.files) {
    entries.set('assets/' + id, new Uint8Array(1))
    omitted += file.size - 1
  }
  return encodeArchive(entries).byteLength + omitted
}

const escaped = '字"\\\n\u0000\ud83d'
const compensation = 'x'.repeat(Buffer.byteLength(JSON.stringify(escaped)) - 2)

function atZipLimit() {
  const text = createTextLayer(1, 10, 10)
  const photo = (id: string): Layer => ({
    id,
    assetId: id.repeat(64),
    name: '',
    x: 10,
    y: 10,
    width: 20,
    height: 20,
    rotation: 0,
    opacity: 1,
    visible: true,
  })
  const target = photo('d')
  const shared = ['a', 'b', 'c'].map(photo)
  const revise = (content: string, name = '', assetId = original): Project => ({
    version: 1,
    width: 640,
    height: 480,
    layers: [{ ...text, text: { ...text.text, content } }, { ...target, assetId, name }, ...shared],
  })
  shared[0].name = 'x'.repeat(MAX_ARCHIVE_BYTES - zipBytes(revise('', compensation)))
  const base = revise('', compensation)
  expect(zipBytes(base)).toBe(MAX_ARCHIVE_BYTES)
  warmProject(snapshot(base))
  return { base, revise }
}

it('matches full serialization across mixed edits, asset replacement, reorder and branching', () => {
  const { base, revise } = atZipLimit()
  const capture = vi.fn(snapshot)
  function accept(previous: Project, next: Project, spare = 0) {
    expect(zipBytes(next)).toBe(MAX_ARCHIVE_BYTES - spare)
    checkEdit(previous, next, capture)
    return next
  }
  function reject(previous: Project, next: Project) {
    expect(() => prepareManifest(snapshot(next))).toThrow('ZIP32')
    expect(() => checkEdit(previous, next, capture)).toThrow('ZIP32')
  }

  // An isolated surrogate takes six JSON bytes. Completing the emoji uses four UTF-8 bytes.
  const balanced = accept(base, revise(escaped))
  const paired = escaped + '\ude00'
  const shorter = accept(balanced, revise(paired), 2)
  reject(shorter, revise(paired, '字'))
  const exact = accept(shorter, revise(paired, '"'))
  expect(capture).not.toHaveBeenCalled()

  const excess = revise(paired, '"', larger)
  reject(exact, excess)
  const spare = accept(exact, revise(paired, 'x'), 1)
  const swapped = accept(spare, revise(paired, 'x', larger))
  expect(prepareManifest(snapshot(swapped)).byteLength).toBe(
    prepareManifest(snapshot(spare)).byteLength,
  )
  reject(swapped, excess)

  const reverse = (p: Project) => ({ ...p, layers: [...p.layers].reverse() })
  const reordered = accept(swapped, reverse(swapped))
  capture.mockClear()
  reject(reordered, reverse(excess))
  accept(reordered, reverse(revise(paired, '', larger)), 1)
  // The earlier branch still has its original two bytes available.
  accept(shorter, revise(paired, '\n'))
  expect(capture).not.toHaveBeenCalled()
})

it.each([1, 2])(
  'can unlock %i layer(s) after reopening a project locked at exactly 4 MiB',
  async (count) => {
    const groupId = count === 2 ? 'pair' : undefined
    const layers = Array.from({ length: count }, (_, i) => ({
      ...createTextLayer(i, 20, 20),
      groupId,
    }))
    const board: Project = { version: 1, width: 640, height: 480, layers }
    const growth = Buffer.byteLength(',"locked":true') * count
    layers[0].text.content += 'x'.repeat(
      MAX_MANIFEST_BYTES - growth - prepareManifest(captureProject(board)).length,
    )
    const get = useEditor.getState
    const e = get()
    onTestFinished(e.reset)
    e.loadProject(board)
    expect(e.patch(layers[0].id, { locked: true })).toBe(true)
    const bytes = await encodeProject(get().project)
    expect(decodeArchive(bytes).get('project.json')?.length).toBe(MAX_MANIFEST_BYTES)
    const { project } = await prepareProject(bytes)
    e.loadProject(project)
    e.select(layers[0].id)
    expect(e.patch(layers[0].id, { locked: false })).toBe(true)
    expect(get().project.layers.some((layer) => layer.locked)).toBe(false)
    e.undo()
    expect(get().project === project).toBe(true)
    e.redo()
    e.remove(layers[0].id)
    expect(get().project.layers).toHaveLength(0)
  },
)

it('accepts the exact canonical V2 limit but rejects one extra byte before replacing a project', async () => {
  const layer = { ...createTextLayer(1, 10, 10), name: '' }
  const project: Project = { version: 2, width: 1000, height: 30, layers: [layer] }
  const json = JSON.stringify({ format: 'pixel-studio', formatVersion: 2, project, assets: [] })
  const compact = json.replace('"width":1000', '"width":1e3')
  function archive(extra: number) {
    const padding = 'x'.repeat(MAX_MANIFEST_BYTES - Buffer.byteLength(json) + extra)
    const raw = Buffer.from(compact.replace('"name":""', `"name":"${padding}"`))
    expect(raw.length).toBe(MAX_MANIFEST_BYTES - 1 + extra)
    return encodeArchive(new Map([['project.json', raw]]))
  }
  const current = await prepareProject(archive(0))
  expect(prepareManifest(captureProject(current.project))).toHaveLength(MAX_MANIFEST_BYTES)
  await expect(prepareProject(archive(1))).rejects.toThrow('清单条目大小')
})

it('requires a three-byte saving after a V1 exponent expands and negative zero contracts', async () => {
  const project: Project = {
    version: 1,
    width: 640,
    height: 480,
    layers: [
      { ...createTextLayer(1, 1e-6, 0), name: '' },
      { ...createTextLayer(2, 10, 10), name: '原稿' },
    ],
  }
  const json = JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets: [] })
  const compact = json.replace('"x":0.000001', '"x":1e-6').replace('"y":0', '"y":-0')
  expect(json.length - compact.length).toBe(3)
  const padding = 'x'.repeat(MAX_MANIFEST_BYTES - Buffer.byteLength(compact))
  const raw = new TextEncoder().encode(compact.replace('"name":""', `"name":"${padding}"`))
  expect(raw.byteLength).toBe(MAX_MANIFEST_BYTES)
  const archive = encodeArchive(new Map([['project.json', raw]]))
  const { project: opened, publishAssets } = await prepareProject(archive)
  publishAssets()
  const [unchanged, edited] = opened.layers
  expect(unchanged.y).toBe(-0)
  const editor = useEditor.getState()
  onTestFinished(editor.reset)
  editor.loadProject(opened)
  const insufficient = { ...opened, layers: [unchanged, { ...edited, name: '稿a' }] }
  expect(() => prepareManifest(captureProject(insufficient))).toThrow('清单条目大小')
  expect(editor.patch(edited.id, { name: '稿a' })).toBe(false)
  expect(editor.patch(edited.id, { name: '稿' })).toBe(true)

  const fixed = useEditor.getState().project
  editor.undo()
  expect(useEditor.getState().project === opened).toBe(true)
  expect(editor.patch(edited.id, { name: '稿a' })).toBe(false)
  expect(draftProject()).toBeNull()
  editor.redo()
  expect(useEditor.getState().project === fixed).toBe(true)
  const saved = await encodeProject(fixed)
  expect(decodeArchive(saved).get('project.json')?.byteLength).toBe(MAX_MANIFEST_BYTES)
  const reopened = await prepareProject(saved)
  expect(reopened.project.layers[0].x).toBe(1e-6)
  expect(reopened.project.layers[0].y).toBe(0)
  expect(reopened.project.layers[1].name).toBe('稿')

  editor.markSaved(fixed)
  editor.undo()
  expect(draftProject() === opened).toBe(true)
  // The draft worker receives a structured clone, including any compact V1 fallback.
  const restored = await packProject(structuredClone(captureProject(draftProject()!)))
  expect(Buffer.compare(decodeArchive(restored).get('project.json')!, raw)).toBe(0)
  expect(Buffer.compare(await encodeProject(opened), archive)).toBe(0)
  editor.redo()
  expect(draftProject()).toBeNull()
})
