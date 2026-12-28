import type { Layer, Project } from '../model'
import { getAsset, prepareProjectAssets } from '../assets'
import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { decodeArchive } from './archive'
import { packProject, prepareManifest, type ProjectSnapshot } from './pack'
import { assetId, validateProject } from './schema'

function referenced(project: Project) {
  return new Set(project.layers.flatMap((l) => (l.assetId ? [l.assetId] : [])))
}

export function captureProject(project: Project): ProjectSnapshot {
  return {
    project,
    files: Array.from(referenced(project), (id) => ({ id, file: getAsset(id).file })),
  }
}

/** Check the combined, deduplicated project before import or paste can change history. */
export function checkLayerAddition(project: Project, items: Layer[]) {
  prepareManifest(captureProject({ ...project, layers: [...project.layers, ...items] }))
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
  const publishAssets = await prepareProjectAssets(files)
  return { project, publishAssets }
}
