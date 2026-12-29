import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { collectAssetIds } from '../core/references'
import { assetId, validateProject } from './schema'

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
  if (!object(manifest) || manifest.format !== 'pixel-studio' || manifest.formatVersion !== 1)
    throw Error('不支持此项目文件格式或版本')
  const project = validateProject(manifest.project)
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
  return { project, assets }
}
