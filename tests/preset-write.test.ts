import { expect, it, onTestFinished, vi } from 'vitest'
import { useEditor } from '../src/core/store'
import { defaultMarker, makeMarker } from '../src/marker'
import type { Project } from '../src/model'
import { ProjectConflictError } from '../src/native/project'
import { encodeProject, prepareProject } from '../src/project'
import { decodeArchive, encodeArchive, MAX_MANIFEST_BYTES } from '../src/project/archive'
import { createAutosave } from '../src/project/autosave'
import type { Draft } from '../src/project/draftStorage'
import { parseManifest } from '../src/project/manifest'
import {
  archiveVersion,
  autosaveToken,
  saveToken,
  type ProjectFile,
} from '../src/project/writePolicy'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const name = '同名.pixproj'
const file = (formatVersion: Project['version']) => ({
  name,
  token: `v${formatVersion}`,
  formatVersion,
})
const board = (version: Project['version']): Project => ({
  version,
  width: 320,
  height: 160,
  layers: [],
})

it.each([
  // On disk, outgoing archive, Ctrl+S token. Explicit Save As never reuses a grant.
  [1, 1, 'v1'],
  [1, 2, 'v1'],
  [1, 3, undefined],
  [2, 1, 'v2'],
  [2, 2, 'v2'],
  [2, 3, undefined],
  [3, 1, undefined],
  [3, 2, undefined],
  [3, 3, 'v3'],
] as const)('checks manual overwrite of V%i with V%i', (disk, outgoing, token) => {
  expect(saveToken(file(disk), outgoing, false, false)).toBe(token)
  expect(saveToken(file(disk), outgoing, true, false)).toBeUndefined()
})

it.each([2, 3] as const)('never infers V%i overwrite permission from the file name', (version) => {
  const targets: ProjectFile[] = [{ name: null }, { name }, { name, formatVersion: version }]
  for (const target of targets) {
    expect(autosaveToken(target, board(version))).toBeUndefined()
    expect(saveToken(target, version, false, false)).toBeUndefined()
  }
  const revoked = { name, conflicted: true } as const
  expect(autosaveToken(revoked, board(version))).toBeUndefined()
  expect(() => saveToken(revoked, version, false, false)).toThrow(ProjectConflictError)
  expect(saveToken(revoked, version, true, false)).toBeUndefined()
})

function encodedVersion(bytes: Uint8Array) {
  return parseManifest(decodeArchive(bytes).get('project.json')!).formatVersion
}

it('keeps a normal V1 grant manual until saving the migrated V2 archive', async () => {
  const legacy = board(1)
  const json = { format: 'pixel-studio', formatVersion: 1, project: legacy, assets: [] }
  const bytes = encodeArchive(new Map([['project.json', Buffer.from(JSON.stringify(json))]]))
  const { project, formatVersion } = await prepareProject(bytes, 'editor')
  expect(formatVersion).toBe(1)
  expect(project.version).toBe(2)
  expect(archiveVersion(legacy)).toBe(2)
  expect(archiveVersion(project)).toBe(2)
  const opened = file(formatVersion)
  expect(autosaveToken(opened, project)).toBeUndefined()
  expect(autosaveToken(opened, board(3))).toBeUndefined()
  const written = encodedVersion(await encodeProject(project))
  expect(written).toBe(2)
  expect(saveToken(opened, written, false, false)).toBe('v1')
  expect(autosaveToken({ ...opened, formatVersion: written }, project)).toBe('v1')
})

it('undo to the original compact V1 snapshot suspends V2 autosave until redo', async () => {
  // Expanding 1e3 to 1000 would push the canonical manifest one byte over budget.
  const marker = { ...makeMarker(defaultMarker, 1, { x: 10, y: 10 }), name: '' }
  const project = { ...board(1), width: 1000, layers: [marker] }
  const json = () =>
    Buffer.from(
      JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project, assets: [] }).replace(
        '"width":1000',
        '"width":1e3',
      ),
    )
  marker.name = 'n'.repeat(MAX_MANIFEST_BYTES - json().length)
  const opened = await prepareProject(encodeArchive(new Map([['project.json', json()]])), 'editor')
  const get = useEditor.getState
  onTestFinished(get().reset)
  get().loadProject(opened.project)
  expect(opened.project.version).toBe(2)
  expect(archiveVersion(opened.project)).toBe(1)
  expect(encodedVersion(await encodeProject(opened.project))).toBe(1)
  expect(autosaveToken(file(1), opened.project)).toBeUndefined()
  expect(get().remove(marker.id)).toBe(true)
  const edited = get().project
  expect(encodedVersion(await encodeProject(edited))).toBe(2)
  expect(autosaveToken(file(1), edited)).toBeUndefined()
  get().markSaved(edited)
  const saved = { ...file(1), formatVersion: archiveVersion(edited) }
  get().undo()
  expect(get().project).toBe(opened.project)
  expect(autosaveToken(saved, get().project)).toBeUndefined()
  get().redo()
  expect(get().project).toBe(edited)
  expect(autosaveToken(saved, get().project)).toBe(saved.token)
})

it.each([2, 3] as const)('cancels pending V%i writes on a format change', async (version) => {
  const target = file(version)
  const same = board(version)
  const other = board(version === 2 ? 3 : 2)
  const writeDraft = vi.fn<(draft: Draft) => Promise<void>>().mockResolvedValue(undefined)
  const io = {
    encodeDraft: async (project: Project) => new Blob([await encodeProject(project)]),
    writeDraft,
    removeDraft: vi.fn(async () => {}),
  }
  const write = vi
    .fn<(bytes: Uint8Array, token: string) => Promise<void>>()
    .mockResolvedValue(undefined)
  const writer = { write, saved: vi.fn(), conflict: vi.fn() }
  const queue = createAutosave(vi.fn(), null, io, writer)
  onTestFinished(queue.cancel)
  function update(project: Project) {
    queue.update(project, name, autosaveToken(target, project))
  }
  // Change the snapshot after encoding but before the first transaction resolves.
  writeDraft.mockImplementationOnce(async () => update(other))
  update(same)
  queue.flush()
  expect(await queue.settled()).toBe(true)
  queue.flush()
  expect(await queue.settled()).toBe(true)
  expect(writeDraft).toHaveBeenCalledTimes(2)
  const latest = writeDraft.mock.calls[1][0]
  expect(latest.version).toBe(2)
  expect(encodedVersion(new Uint8Array(await latest.blob.arrayBuffer()))).toBe(other.version)
  expect(writer.write).not.toHaveBeenCalled()
  expect(writer.saved).not.toHaveBeenCalled()
  update(same)
  queue.flush()
  expect(await queue.settled()).toBe(true)
  expect(writer.write).toHaveBeenCalledExactlyOnceWith(await encodeProject(same), target.token)
  expect(writer.saved).toHaveBeenCalledExactlyOnceWith(same)
})
