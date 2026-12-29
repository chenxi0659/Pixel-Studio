import type { Project } from '../model'
import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { checkProjectSize, encodeArchive, measureArchive } from './archive'
import { validateProject } from './schema'

export interface ProjectSnapshot {
  project: Project
  files: { id: string; file: File }[]
  /** Structured cloning preserves the reference equality check in the autosave worker. */
  original?: { project: Project; manifest: Uint8Array }
}

/** Keep the exact save representation and its STORE overhead together. No image reads here. */
export function measureManifest({ project, files }: ProjectSnapshot) {
  const document = validateProject(project)
  const sizes = new Map<string, { byteLength: number }>()
  const assets = files.map(({ id, file }) => {
    if (!validAssetName(file.name) || !validAssetMime(file.type)) throw Error('项目素材条目无效')
    sizes.set('assets/' + id, { byteLength: file.size })
    return { id, name: file.name, mime: file.type, size: file.size }
  })
  const manifest = new TextEncoder().encode(
    JSON.stringify({ format: 'pixel-studio', formatVersion: 1, project: document, assets }),
  )
  sizes.set('project.json', manifest)
  return { manifest, size: measureArchive(sizes).size }
}

export function prepareManifest(snapshot: ProjectSnapshot) {
  // Undo may restore the exact V1 document after a later revision has been saved. All new
  // revisions, including edits to such documents, are measured and written canonically.
  if (snapshot.original?.project === snapshot.project) return snapshot.original.manifest
  const { manifest, size } = measureManifest(snapshot)
  checkProjectSize(size)
  return manifest
}

export async function packProject(snapshot: ProjectSnapshot) {
  const manifest = prepareManifest(snapshot)
  const entries = new Map<string, Uint8Array>()
  for (const { id, file } of snapshot.files) {
    entries.set('assets/' + id, new Uint8Array(await file.arrayBuffer()))
  }
  entries.set('project.json', manifest)
  return encodeArchive(entries)
}
