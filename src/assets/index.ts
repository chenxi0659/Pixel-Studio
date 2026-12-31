import { releaseProtected } from '../privacy'
import { releaseThumbnail } from './preview'
import { releaseProxy } from './proxy'
import type { Asset, Layer, Project } from '../model'
import { imageSize } from 'image-size'
import { assetContentId, validAssetMime, validAssetName } from './fileInfo'

const assets = new Map<string, Asset>()
export function getAsset(id: string): Asset {
  const item = assets.get(id)
  if (!item) throw new Error('找不到图片素材，请重新导入')
  return item
}
export function collect(keep: Set<string>) {
  for (const [id, { image }] of assets) {
    if (keep.has(id)) continue
    releaseProtected(image)
    releaseThumbnail(image)
    releaseProxy(image)
    URL.revokeObjectURL(image.src)
    assets.delete(id)
  }
}

const maxBytes = 64 * 1024 * 1024
function totalPixels() {
  let count = 0
  for (const { image } of assets.values()) count += image.naturalWidth * image.naturalHeight
  return count
}

async function inspectFile(file: File) {
  if (!file.size || file.size > maxBytes) throw new Error('图片文件为空或超过 64 MiB')
  const buffer = await file.arrayBuffer()
  const head = new Uint8Array(buffer, 0, Math.min(12, file.size))
  const magic = String.fromCharCode(...head)
  if (!(
    magic.startsWith('\x89PNG\r\n\x1a\n') ||
    magic.startsWith('\xff\xd8\xff') ||
    magic.startsWith('BM') ||
    (magic.startsWith('RIFF') && magic.endsWith('WEBP'))
  ))
    throw new Error('仅支持 PNG、JPEG、WebP 和 BMP')
  const id = await assetContentId(buffer)
  return { id, buffer }
}

async function decodeAsset(
  file: File,
  id: string,
  buffer: ArrayBuffer,
  cachedPixels: number,
): Promise<Asset> {
  function checkPixels(pixels: number) {
    if (!pixels || pixels > 48e6 || cachedPixels + pixels > 128e6)
      throw new Error('超过图片内存限制（单张 4800 万，总计含历史 1.28 亿像素）')
  }
  let dimensions
  try {
    dimensions = imageSize(new Uint8Array(buffer))
  } catch {
    throw new Error('无法读取图片尺寸，请确认文件完整')
  }
  checkPixels(dimensions.width * dimensions.height)
  const image = new Image()
  image.decoding = 'async'
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    checkPixels(image.naturalWidth * image.naturalHeight)
    return { id, file, image }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

/** Validate an immutable copy for a personal pack without adding it to the project cache. */
export async function previewFile<T>(file: File, preview: (asset: Asset) => Promise<T>) {
  if (!validAssetName(file.name) || !validAssetMime(file.type)) throw Error('图片文件名或类型无效')
  const { id, buffer } = await inspectFile(file)
  const copy = new File([buffer], file.name, { type: file.type })
  const asset = await decodeAsset(copy, id, buffer, totalPixels())
  try {
    return await preview(asset)
  } finally {
    URL.revokeObjectURL(asset.image.src)
    asset.image.removeAttribute('src')
  }
}

/** Validate all inputs before publishing the assets together. The editor serializes file jobs. */
export async function prepareProjectAssets(files: ReadonlyMap<string, File>) {
  const staged = new Map<string, Asset>()
  function discard() {
    for (const [id, { image }] of staged)
      if (assets.get(id)?.image !== image) URL.revokeObjectURL(image.src)
    staged.clear()
  }
  let pixels = totalPixels()
  try {
    for (const [expected, file] of files) {
      const { id, buffer } = await inspectFile(file)
      if (id !== expected) throw Error('项目图片内容与清单不匹配')
      const loaded = assets.get(id)
      if (loaded) {
        // Keep the incoming document’s name while sharing its already-decoded pixels.
        staged.set(id, { ...loaded, file })
        continue
      }
      const asset = await decodeAsset(file, id, buffer, pixels)
      pixels += asset.image.naturalWidth * asset.image.naturalHeight
      staged.set(id, asset)
    }
  } catch (error) {
    discard()
    throw error
  }
  function publish() {
    for (const [id, asset] of staged) assets.set(id, asset)
    staged.clear()
  }
  return Object.assign(publish, { discard })
}

export async function importLayer(
  file: File,
  project: Project,
  index: number,
  maxScale: 1 | 0.25 = 1,
): Promise<Layer> {
  const { id: assetId, buffer } = await inspectFile(file)
  const name = validAssetName(file.name) ? file.name : '未命名图片'
  if (!assets.has(assetId)) {
    // A browser File can lose its backing path. Keep the exact bytes already hashed,
    // including when a later insertion reuses the image from the redo branch.
    const copy = new File([buffer], name, { type: validAssetMime(file.type) ? file.type : '' })
    assets.set(assetId, await decodeAsset(copy, assetId, buffer, totalPixels()))
  }
  const { naturalWidth: w, naturalHeight: h } = getAsset(assetId).image
  const scale = Math.min(maxScale, project.width / w, project.height / h)
  const offset = (index % 8) * Math.min(32, project.width / 40, project.height / 40)
  return {
    id: crypto.randomUUID(),
    assetId,
    name,
    // Align unscaled source edges to whole pixels even on odd/even mismatches.
    x:
      scale === 1
        ? Math.round((project.width - w) / 2 + offset) + w / 2
        : project.width / 2 + offset,
    y:
      scale === 1
        ? Math.round((project.height - h) / 2 + offset) + h / 2
        : project.height / 2 + offset,
    width: w * scale,
    height: h * scale,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}
