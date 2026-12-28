import type { Project } from '../model'
import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { archiveLayout, encodeArchive } from './archive'
import { validateProject } from './schema'

export interface ProjectSnapshot {
  project: Project
  files: { id: string; file: File }[]
}

export function prepareManifest({ project, files }: ProjectSnapshot) {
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
  archiveLayout(sizes)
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
