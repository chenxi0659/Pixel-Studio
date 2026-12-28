import type { Project } from '../model'
import { getAsset, prepareProjectAssets } from '../assets'
import { decodeArchive, encodeArchive, MAX_ARCHIVE_BYTES } from './archive'
import { assetId, validateProject } from './schema'

function referenced(project: Project) {
  return new Set(project.layers.flatMap((l) => (l.assetId ? [l.assetId] : [])))
}

export async function encodeProject(project: Project): Promise<Uint8Array> {
  const document = validateProject(project)
  const assets = []
  const entries = new Map<string, Uint8Array>()
  let total = 0
  for (const id of referenced(document)) {
    const { file } = getAsset(id)
    total += file.size
    if (total >= MAX_ARCHIVE_BYTES) throw Error('项目原始素材超过 256 MiB')
    assets.push({ id, name: file.name, mime: file.type, size: file.size })
    entries.set('assets/' + id, new Uint8Array(await file.arrayBuffer()))
  }
  entries.set(
    'project.json',
    new TextEncoder().encode(
      JSON.stringify({
        format: 'pixel-studio',
        formatVersion: 1,
        project: document,
        assets,
      }),
    ),
  )
  return encodeArchive(entries)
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
      typeof item.name !== 'string' ||
      !item.name ||
      item.name.length > 1024 ||
      /[\\/]/.test(item.name) ||
      item.name.includes('\0') ||
      typeof item.mime !== 'string' ||
      item.mime.length > 120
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
