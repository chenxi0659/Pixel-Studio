import { validAssetMime, validAssetName } from '../assets/fileInfo'
import { collectAssetIds, imageOwners } from '../core/references'
import type { Layer } from '../model'
import {
  assetId,
  CURRENT_DOCUMENT_VERSION,
  LEGACY_DOCUMENT_VERSION,
  migrateProject,
  PRESET_DOCUMENT_VERSION,
} from './schema'

export const CURRENT_FORMAT_VERSION = CURRENT_DOCUMENT_VERSION
export const LEGACY_FORMAT_VERSION = LEGACY_DOCUMENT_VERSION
export const PRESET_FORMAT_VERSION = PRESET_DOCUMENT_VERSION

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function hasLayerState(layer: Layer) {
  if (layer.preset) return imageOwners(layer).some(hasLayerState)
  return !!layer.redactions?.some((r) => r.layerState !== undefined)
}

function clearLayerState(layer: unknown) {
  if (!object(layer) || !Array.isArray(layer.redactions)) return
  for (const r of layer.redactions as unknown[]) if (object(r)) delete r.layerState
}

// Old readers tolerated extra fields. Don't interpret these as an owner or hidden cover.
function readExtensions(manifest: Record<string, unknown>) {
  const presets = manifest.formatVersion === PRESET_FORMAT_VERSION
  const marked = manifest.formatVersion !== LEGACY_FORMAT_VERSION && manifest.redactionLayers === 1
  if (!marked && manifest.redactionLayers !== undefined) throw Error('不支持此打码图层版本')
  const project = manifest.project
  if (!object(project) || !Array.isArray(project.layers)) return
  for (const layer of project.layers as unknown[]) {
    if (!object(layer)) continue
    if (!presets) delete layer.preset
    if (marked) continue
    clearLayerState(layer)
    const mask = layer.preset
    if (!object(mask)) continue
    if (object(mask.background)) clearLayerState(mask.background.image)
    if (Array.isArray(mask.windows))
      for (const w of mask.windows as unknown[]) if (object(w)) clearLayerState(w.image)
  }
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
    (manifest.formatVersion !== LEGACY_FORMAT_VERSION &&
      manifest.formatVersion !== CURRENT_FORMAT_VERSION &&
      manifest.formatVersion !== PRESET_FORMAT_VERSION)
  )
    throw Error('不支持此项目文件格式或版本')
  readExtensions(manifest)
  const project = migrateProject(manifest.project, manifest.formatVersion)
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
