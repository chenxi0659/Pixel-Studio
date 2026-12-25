import { releaseProtected } from '../privacy'
import type { Asset, Layer, Project } from '../model'
import { imageSize } from 'image-size'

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
    URL.revokeObjectURL(image.src)
    assets.delete(id)
  }
}

export async function importLayer(file: File, project: Project, index: number): Promise<Layer> {
  if (file.size > 64 * 1024 * 1024) throw new Error('文件超过 64 MiB')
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
  const assetId = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  if (!assets.has(assetId)) {
    // Reject oversized images before the browser allocates the decoded surface.
    let dimensions
    try {
      dimensions = imageSize(new Uint8Array(buffer))
    } catch {
      throw new Error('无法读取图片尺寸，请确认文件完整')
    }
    let cachedPixels = 0
    for (const { image } of assets.values())
      cachedPixels += image.naturalWidth * image.naturalHeight
    function checkPixels(pixels: number) {
      if (!pixels || pixels > 48e6 || cachedPixels + pixels > 128e6)
        throw new Error('超过图片内存限制（单张 4800 万，总计含历史 1.28 亿像素）')
    }
    checkPixels(dimensions.width * dimensions.height)
    const image = new Image()
    image.decoding = 'async'
    const url = URL.createObjectURL(file)
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('无法解码图片'))
        image.src = url
      })
      checkPixels(image.naturalWidth * image.naturalHeight)
      await image.decode()
      assets.set(assetId, { id: assetId, file, image })
    } catch (e) {
      URL.revokeObjectURL(url)
      throw e
    }
  }
  const { naturalWidth: w, naturalHeight: h } = getAsset(assetId).image
  const scale = Math.min(1, project.width / w, project.height / h)
  const offset = (index % 8) * Math.min(32, project.width / 40, project.height / 40)
  return {
    id: crypto.randomUUID(),
    assetId,
    name: file.name,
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
