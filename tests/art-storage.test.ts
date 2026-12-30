import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { collect } from '../src/assets'
import { copyLayers } from '../src/core/copyLayers'
import { imageOwners } from '../src/core/references'
import { draftProject, useEditor } from '../src/core/store'
import type { Layer, PresetWindow, Project } from '../src/model'
import { ProjectConflictError } from '../src/native/project'
import { captureProject, encodeProject, prepareProject } from '../src/project'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { createAutosave } from '../src/project/autosave'
import type { Draft } from '../src/project/draftStorage'
import { packProject } from '../src/project/pack'
import {
  archiveHasArt,
  archiveVersion,
  autosaveToken,
  saveToken,
  type ProjectFile,
} from '../src/project/writePolicy'

const get = useEditor.getState
const name = '同名.pixproj'
const png = new PNG({ width: 1, height: 1 })
png.data.set([40, 80, 160, 255])
const bytes = Uint8Array.from(PNG.sync.write(png))
const id = createHash('sha256').update(bytes).digest('hex')
const meta = { id, name: '原图.png', mime: 'image/png', size: bytes.length }
const decode = vi.fn(async () => {})

beforeEach(() => {
  decode.mockClear()
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1
      naturalHeight = 1
      decode = decode
    },
  )
})

afterEach(() => {
  get().reset()
  collect(new Set())
  vi.unstubAllGlobals()
})

function photo(
  key: string,
  decoration: Layer['decoration'] = { radius: 4 },
): PresetWindow['image'] {
  return {
    id: key,
    name: key,
    assetId: id,
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    rotation: 0,
    opacity: 1,
    visible: true,
    decoration,
  }
}

function board(version: Project['version'], decoration?: Layer['decoration']): Project {
  return { version, width: 800, height: 600, layers: [photo('a'), photo('b', decoration)] }
}

function nested() {
  const child = { ...photo('child'), x: 150 }
  const background = photo('background')
  const left = { left: 0, top: 0, right: 100, bottom: 100 }
  const parent: Layer = {
    id: 'parent',
    name: '预设',
    x: 100,
    y: 50,
    width: 200,
    height: 100,
    rotation: 0,
    opacity: 1,
    visible: false,
    locked: true,
    preset: {
      x: 0,
      y: 0,
      scale: 1,
      backgroundFrame: { ...left, right: 200 },
      background: { kind: 'image', image: background },
      windows: [
        { id: 'one', frame: left, image: photo('first') },
        { id: 'two', frame: { ...left, left: 100, right: 200 }, image: child },
      ],
    },
  }
  return { project: { ...board(3), layers: [parent] }, child, background }
}

// Build the input independently of the writer, including legacy and malformed documents.
function archive(project: Project) {
  const data = { format: 'pixel-studio', formatVersion: project.version, project, assets: [meta] }
  return encodeArchive(
    new Map<string, Uint8Array>([
      ['project.json', Buffer.from(JSON.stringify(data))],
      [`assets/${id}`, bytes],
    ]),
  )
}

async function reject(project: Project) {
  await expect(prepareProject(archive(project), 'editor')).rejects.toThrow('无效或重复图层')
  expect(decode).not.toHaveBeenCalled()
  const files = [{ id, file: new File([bytes], meta.name, { type: meta.mime }) }]
  await expect(packProject({ project, files })).rejects.toThrow('无效或重复图层')
}

async function roundTrip(project: Project) {
  const opened = await prepareProject(archive(project), 'editor')
  expect(opened.project).toEqual(project)
  expect(archiveHasArt(opened.project)).toBe(true)
  opened.publishAssets()
  const worker = structuredClone(captureProject(opened.project))
  const manual = await encodeProject(opened.project)
  collect(new Set())
  for (const saved of [manual, await packProject(worker)]) {
    const entries = decodeArchive(saved)
    expect(entries.size).toBe(2)
    expect(entries.get(`assets/${id}`)).toEqual(bytes)
    const reopened = await prepareProject(saved, 'editor')
    expect(reopened.formatVersion).toBe(project.version)
    expect(reopened.project).toEqual(project)
    expect(archiveHasArt(reopened.project)).toBe(true)
    reopened.publishAssets.discard()
  }
}

it.each([{ artFrame: 'instant' }, { tape: true }] as const)(
  'rejects V1 decoration %j before migration',
  async (decoration) => {
    await reject(board(1, decoration))
  },
)

it.each([2, 3] as const)('round-trips art in manual and draft V%i archives', async (version) => {
  const project = board(version, { artFrame: 'instant', padding: 10, background: 'solid' })
  project.layers.push(
    photo('c', { artFrame: 'film' }),
    photo('d', { artFrame: 'torn', tape: true }),
  )
  await roundTrip(project)
})

it('pastes independent art on a photo, window and background into V2 in one transaction', async () => {
  const { project, child, background } = nested()
  child.decoration = { artFrame: 'film' }
  background.decoration = { artFrame: 'torn', tape: true }
  project.layers.push(photo('print', { artFrame: 'instant' }))
  const opened = await prepareProject(archive(project), 'editor')
  opened.publishAssets()
  const target = board(2)
  get().loadProject(target)
  const copies = copyLayers(opened.project.layers, target.layers, 'paste')
  expect(get().add(copies, 'paste')).toBe(true)
  const pasted = get().project
  expect(pasted.version).toBe(3)
  const sources = opened.project.layers.flatMap(imageOwners)
  const owners = pasted.layers.slice(2).flatMap(imageOwners)
  expect(owners).toHaveLength(4)
  owners.forEach((copy, i) => {
    expect(copy.id).not.toBe(sources[i].id)
    expect(copy.decoration).toEqual(sources[i].decoration)
    expect(copy.decoration).not.toBe(sources[i].decoration)
  })
  get().undo()
  expect(get().project).toBe(target)
  get().redo()
  expect(get().project).toBe(pasted)
  await roundTrip(pasted)
})

it.each(['child', 'background'] as const)(
  'detects art only on a hidden V3 preset %s',
  async (key) => {
    const fixture = nested()
    fixture[key].decoration = key === 'child' ? { artFrame: 'film' } : { tape: true }
    await roundTrip(fixture.project)
    expect(archiveHasArt(nested().project)).toBe(false)
    expectGrant({ name, token: 'old', formatVersion: 3 }, fixture.project, undefined)
  },
)

it.each(['child', 'background'] as const)(
  'rejects malformed art on a V3 preset %s',
  async (key) => {
    const fixture = nested()
    Object.assign(fixture[key].decoration!, { tape: false })
    await reject(fixture.project)
  },
)

it.each([
  { artFrame: 'paper' },
  { artFrame: null },
  { artFrame: ['film'] },
  { tape: false },
  { tape: 1 },
  { tape: 'true' },
  { tape: null },
  { artFrame: 'film', seed: 4 },
])('rejects malformed or unknown decoration data %j', async (value) => {
  const project = board(2)
  Object.assign(project.layers[1].decoration!, value)
  await reject(project)
})

function expectGrant(target: ProjectFile, project: Project, token: string | undefined) {
  const version = archiveVersion(project)
  const art = archiveHasArt(project)
  expect(autosaveToken(target, project)).toBe(token)
  expect(saveToken(target, version, false, art)).toBe(token)
  expect(saveToken(target, version, true, art)).toBeUndefined()
}

it.each([2, 3] as const)(
  'requires both matching format and art for a V%i file',
  (formatVersion) => {
    const other = formatVersion === 2 ? 3 : 2
    const old = { name, token: 'old', formatVersion }
    const styled = { ...old, token: 'styled', hasArt: true }
    const plain = board(formatVersion)
    const art = board(formatVersion, { tape: true })
    expectGrant(old, plain, old.token)
    expectGrant(old, art, undefined)
    expectGrant(styled, plain, undefined)
    expectGrant(styled, art, styled.token)
    expectGrant(styled, board(other, { artFrame: 'torn' }), undefined)
    expectGrant(old, board(other, { tape: true }), undefined)
    expectGrant({ name }, art, undefined)
    expectGrant({ name, formatVersion, hasArt: true }, art, undefined)
  },
)

it.each([1, 2, 3] as const)(
  'keeps a V%i grant outside style history and switches on Save As',
  async (version) => {
    const opened = await prepareProject(archive(board(version)), 'editor')
    opened.publishAssets()
    const old = { name, token: 'old', formatVersion: opened.formatVersion, hasArt: false }
    const plain = opened.project
    get().loadProject(plain)
    get().selectMany(['a', 'b'])
    const recipe = {
      mode: 'stack',
      tilt: 12,
      spread: 70,
      variation: 25,
      overlap: 40,
      frame: 'torn',
      color: '#eeeecc',
      shadow: true,
      tape: true,
    } as const
    expect(get().applyArtStyle(recipe, 13)).toBe(true)
    const styled = get().project
    expect(archiveHasArt(styled)).toBe(true)
    expect(archiveVersion(styled)).toBe(version === 1 ? 2 : version)
    expectGrant(old, styled, undefined)
    get().undo()
    expect(get().project).toBe(plain)
    expect(archiveHasArt(plain)).toBe(false)
    expect(saveToken(old, archiveVersion(plain), false, false)).toBe(old.token)
    expect(autosaveToken(old, plain)).toBe(version === 1 ? undefined : old.token)
    get().redo()
    expectGrant(old, get().project, undefined)

    const saved = await prepareProject(await encodeProject(styled), 'editor')
    saved.publishAssets.discard()
    expect(saved.project).toEqual(styled)
    const next = { name, token: 'new', formatVersion: saved.formatVersion, hasArt: true }
    get().markSaved(styled)
    get().undo()
    expect(draftProject()).toBe(plain)
    expectGrant(next, plain, undefined)
    get().redo()
    expectGrant(next, get().project, next.token)
    for (const key of ['a', 'b']) {
      get().select(key)
      get().resetDecoration(key)
      expectGrant(next, get().project, key === 'a' ? next.token : undefined)
    }
    get().undo()
    expectGrant(next, get().project, next.token)

    // A conflict revokes the target, including for the previously saved art snapshot.
    const revoked = { name, conflicted: true } as const
    get().invalidateSavepoint()
    get().undo()
    expect(draftProject()).toBe(styled)
    expect(autosaveToken(revoked, styled)).toBeUndefined()
    expect(() => saveToken(revoked, next.formatVersion, false, true)).toThrow(ProjectConflictError)
    expect(saveToken(revoked, next.formatVersion, true, true)).toBeUndefined()
  },
)

it('cancels the pending file write when a hidden background gains tape during draft storage', async () => {
  const target = { name, token: 'old', formatVersion: 3, hasArt: false } as const
  const plain = nested().project
  const { project: styled, background } = nested()
  background.decoration = { tape: true }
  const opened = await prepareProject(archive(plain), 'editor')
  opened.publishAssets()
  const writeDraft = vi.fn<(draft: Draft) => Promise<void>>().mockResolvedValue(undefined)
  const writer = { write: vi.fn(async () => {}), saved: vi.fn(), conflict: vi.fn() }
  const queue = createAutosave(
    vi.fn(),
    null,
    {
      encodeDraft: async (project) => new Blob([await encodeProject(project)]),
      writeDraft,
      removeDraft: vi.fn(async () => {}),
    },
    writer,
  )
  onTestFinished(queue.cancel)
  function update(project: Project) {
    queue.update(project, name, autosaveToken(target, project))
  }
  writeDraft.mockImplementationOnce(async () => update(styled))
  update(plain)
  queue.flush()
  await queue.settled()
  queue.flush()
  await queue.settled()
  expect(writeDraft).toHaveBeenCalledTimes(2)
  const draft = writeDraft.mock.calls[1][0]
  expect(new Uint8Array(await draft.blob.arrayBuffer())).toEqual(await encodeProject(styled))
  expect(writer.write).not.toHaveBeenCalled()
  expect(writer.saved).not.toHaveBeenCalled()
  update(plain)
  queue.flush()
  await queue.settled()
  expect(writer.write).toHaveBeenCalledExactlyOnceWith(await encodeProject(plain), target.token)
})
