import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { collectAssetIds } from '../core/references'
import { assetId, CURRENT_DOCUMENT_VERSION, LEGACY_DOCUMENT_VERSION, migrateProject, validateProject } from './schema'

export const CURRENT_FORMAT_VERSION = 2 as const
export const LEGACY_FORMAT_VERSION = 1 as const

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Opening a V1 project and reusing its compact JSON must accept the same references. */
export function parseManifest(bytes: Uint8Array) {
  let manifest: unknown
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw Error('项目清单无法读取')
  }
  if (
    !object(manifest) ||
    manifest.format !== 'pixel-studio' ||
    (manifest.formatVersion !== LEGACY_FORMAT_VERSION && manifest.formatVersion !== CURRENT_FORMAT_VERSION)
  )
    throw Error('不支持此项目文件格式或版本')
  const rawProject = validateProject(manifest.project)
  if (
    (manifest.formatVersion === LEGACY_FORMAT_VERSION && rawProject.version !== LEGACY_DOCUMENT_VERSION) ||
    (manifest.formatVersion === CURRENT_FORMAT_VERSION && rawProject.version !== CURRENT_DOCUMENT_VERSION)
  )
    throw Error('项目文档版本与清单版本不匹配')
  const project = migrateProject(rawProject)
  const ids = collectAssetIds(project.layers)
  if (!Array.isArray(manifest.assets) || manifest.assets.length !== ids.size)
    throw Error('项目素材清单与图层引用不符')
  const assets = new Map<string, { name: string; mime: string; size: number }>()
  for (const item of manifest.assets as unknown[]) {
    if (
      !object(item) ||
      !assetId(item.id) ||
      !ids.delete(item.id) ||
      !validAssetName(item.name) ||
      !validAssetMime(item.mime) ||
      typeof item.size !== 'number' ||
      !Number.isSafeInteger(item.size) ||
      item.size < 1
    )
      throw Error('项目素材条目无效')
    assets.set(item.id, { name: item.name, mime: item.mime, size: item.size })
  }
  return { project, assets, formatVersion: manifest.formatVersion }
}
