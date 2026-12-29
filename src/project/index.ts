import type { Project } from '../model'
import { getAsset, prepareProjectAssets } from '../assets'
import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { decodeArchive, MAX_ARCHIVE_BYTES, MAX_MANIFEST_BYTES } from './archive'
import { checkEdit, warmProject } from './budget'
import { packProject, type ProjectSnapshot } from './pack'
import { assetId, MAX_LAYERS, validateProject } from './schema'

export { checkTextContent } from './budget'

// Only a non-canonical V1 document that would grow past a limit needs its original JSON.
// Keep it outside the document, with exactly the lifetime of that immutable history entry.
const compactManifests = new WeakMap<Project, Uint8Array>()

function referenced(project: Project) {
  return new Set(project.layers.flatMap((l) => (l.assetId ? [l.assetId] : [])))
}

export function captureProject(project: Project): ProjectSnapshot {
  const manifest = compactManifests.get(project)
  return {
    project,
    ...(manifest && { original: { project, manifest } }),
    files: Array.from(referenced(project), (id) => ({ id, file: getAsset(id).file })),
  }
}

export function checkLayerCount(count: number) {
  if (count > MAX_LAYERS)
    throw Error(`每个项目最多 ${MAX_LAYERS.toLocaleString('en-US')} 个图层，请先删除不需要的图层`)
}

/** Check before publishing a new document, including live edits visible to autosave. */
export function checkProjectEdit(previous: Project, candidate: Project): void {
  checkLayerCount(candidate.layers.length)
  checkEdit(previous, candidate, captureProject)
}

export async function encodeProject(project: Project) {
  return packProject(captureProject(project))
}

function object(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export async function prepareProject(bytes: Uint8Array) {
  const entries = decodeArchive(bytes)
  const json = entries.get('project.json')
  if (!json) throw Error('项目文件缺少清单')
  let manifest: unknown
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json))
  } catch {
    throw Error('项目清单无法读取')
  }
  if (!object(manifest) || manifest.format !== 'pixel-studio' || manifest.formatVersion !== 1)
    throw Error('不支持此项目文件格式或版本')
  const project = validateProject(manifest.project)
  const ids = referenced(project)
  if (!Array.isArray(manifest.assets) || manifest.assets.length !== ids.size)
    throw Error('项目素材清单与图层引用不符')
  const files = new Map<string, File>()
  for (const item of manifest.assets as unknown[]) {
    if (
      !object(item) ||
      !assetId(item.id) ||
      !ids.delete(item.id) ||
      !validAssetName(item.name) ||
      !validAssetMime(item.mime)
    )
      throw Error('项目素材条目无效')
    const path = 'assets/' + item.id
    const body = entries.get(path)
    if (!body?.length || body.length !== item.size) throw Error('项目素材缺失或长度不符')
    files.set(item.id, new File([Uint8Array.from(body)], item.name, { type: item.mime }))
    entries.delete(path)
  }
  if ([...entries.keys()].some((path) => path !== 'project.json' && path !== 'thumbnail.webp'))
    throw Error('项目包含未登记素材')
  // Assets are still staged. A loaded file can have the same content ID but different metadata.
  const size = warmProject({ project, files: Array.from(files, ([id, file]) => ({ id, file })) })
  if (size.manifestBytes > MAX_MANIFEST_BYTES || size.archiveBytes > MAX_ARCHIVE_BYTES) {
    // decodeArchive returns views of the entire ZIP. Copy only the verified manifest.
    compactManifests.set(project, Uint8Array.from(json))
  }
  const publishAssets = await prepareProjectAssets(files)
  return { project, publishAssets }
}
