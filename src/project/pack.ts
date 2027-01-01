import type { Project } from '../model'
import { assetContentId, validAssetMime, validAssetName } from '../assets/fileInfo'
import { collectAssetIds } from '../core/references'
import {
  checkProjectSize,
  createArchiveWriter,
  exceedsProjectSize,
  measureArchive,
} from './archive'
import { parseManifest, LEGACY_FORMAT_VERSION, hasLayerState } from './manifest'
import { migrateProject } from './schema'

export interface ProjectSnapshot {
  project: Project
  files: { id: string; file: File }[]
  /** Structured cloning preserves the reference equality check in the autosave worker. */
  original?: { project: Project; manifest: Uint8Array }
}

function checkSnapshotFiles({ project, files }: ProjectSnapshot) {
  const ids = collectAssetIds(project.layers)
  const mismatch = '项目素材清单与图层引用不符'
  if (files.length !== ids.size) throw Error(mismatch)
  const sizes = new Map<string, { byteLength: number }>()
  // Consume each ID once so a duplicate cannot mask a missing file, regardless of order.
  for (const entry of files) {
    if (!entry?.file || !ids.delete(entry.id)) throw Error(mismatch)
    const { id, file } = entry
    if (!validAssetName(file.name) || !validAssetMime(file.type)) throw Error('项目素材条目无效')
    sizes.set('assets/' + id, { byteLength: file.size })
  }
  return sizes
}

/** A legacy compact file may retain its old JSON bytes only when its metadata still matches. */
function checkOriginalManifest(
  snapshot: ProjectSnapshot,
  manifest: Uint8Array,
  current: ReturnType<typeof measureManifest>,
) {
  // STORE headers, entry paths and validated files are identical for both representations.
  checkProjectSize({
    manifestBytes: manifest.byteLength,
    archiveBytes: current.size.archiveBytes - current.size.manifestBytes + manifest.byteLength,
  })
  const { project, assets, formatVersion } = parseManifest(manifest)
  if (formatVersion !== LEGACY_FORMAT_VERSION) throw Error('项目原始清单版本无效')
  if (JSON.stringify(project) !== JSON.stringify(current.document))
    throw Error('项目原始清单与当前项目不符')
  for (const { id, file } of snapshot.files) {
    const entry = assets.get(id)!
    // Match the File constructor used on open (e.g. IMAGE/PNG becomes image/png).
    const expected = new File([], entry.name, { type: entry.mime })
    if (expected.name !== file.name || expected.type !== file.type || entry.size !== file.size)
      throw Error('项目原始清单素材与文件不符')
  }
}

/** Keep the exact save representation and its STORE overhead together. No image reads here. */
export function measureManifest(snapshot: ProjectSnapshot) {
  const document = migrateProject(snapshot.project)
  const sizes = checkSnapshotFiles(snapshot)
  const assets = snapshot.files.map(({ id, file }) => ({
    id,
    name: file.name,
    mime: file.type,
    size: file.size,
  }))
  const manifest = new TextEncoder().encode(
    JSON.stringify({
      format: 'pixel-studio',
      formatVersion: document.version,
      ...(document.layers.some(hasLayerState) && { redactionLayers: 1 }),
      project: document,
      assets,
    }),
  )
  sizes.set('project.json', manifest)
  return { manifest, size: measureArchive(sizes).size, document }
}

export function prepareManifest(snapshot: ProjectSnapshot) {
  // Undo may restore the exact V1 document after a later revision has been saved. All new
  // revisions, including edits to such documents, are measured and written canonically.
  const current = measureManifest(snapshot)
  if (snapshot.original?.project === snapshot.project) {
    checkOriginalManifest(snapshot, snapshot.original.manifest, current)
    if (exceedsProjectSize(current.size)) return Uint8Array.from(snapshot.original.manifest)
  }
  checkProjectSize(current.size)
  return current.manifest
}

export async function packProject(snapshot: ProjectSnapshot) {
  const manifest = prepareManifest(snapshot)
  // Pin immutable File references across awaits even if the caller reuses its snapshot array.
  const files = snapshot.files.map(({ id, file }) => ({ id, file }))
  const sizes = checkSnapshotFiles(snapshot)
  sizes.set('project.json', manifest)
  const writer = createArchiveWriter(sizes)
  for (const { id, file } of files) {
    const buffer = await file.arrayBuffer()
    if (buffer.byteLength !== file.size) throw Error('项目图片文件大小不符')
    if ((await assetContentId(buffer)) !== id) throw Error('项目图片内容与清单不匹配')
    writer.append('assets/' + id, new Uint8Array(buffer))
  }
  writer.append('project.json', manifest)
  return writer.finish()
}
