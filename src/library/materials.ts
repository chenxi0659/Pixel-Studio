import { importLayer, previewFile } from '../assets'
import type { Project } from '../model'
import { pickImages } from '../native'
import { builtinFile } from './collections'
import { drawingFile, drawings, encodePng } from './images'
import { readLibrary, type LocalMaterial } from './storage'

export async function chooseMaterials() {
  const files = await pickImages((count) => {
    if (count > 100) throw Error('素材库最多保存 100 张图片')
  })
  if (files.reduce((bytes, file) => bytes + file.size, 0) > 64 * 1024 * 1024)
    throw Error('素材库原图合计不能超过 64 MiB')
  const items: LocalMaterial[] = []
  const ids = new Set<string>()
  for (const file of files) {
    try {
      await previewFile(file, async ({ id, image, file }) => {
        if (ids.has(id)) throw Error('同一素材包内有重复图片')
        ids.add(id)
        const { naturalWidth: width, naturalHeight: height } = image
        const thumbnail = await encodePng(image, Math.min(1, 256 / Math.max(width, height)))
        items.push({ id: 'custom-' + crypto.randomUUID(), file, width, height, thumbnail })
      })
    } catch (error) {
      throw Error(`${file.name}：${error instanceof Error ? error.message : '无法读取图片'}`)
    }
  }
  return items
}

async function personalFile(id: string) {
  const { packs } = await readLibrary()
  const item = packs.flatMap((pack) => pack.items).find((entry) => entry.id === id)
  if (!item) throw Error('本机素材已移除，请重新打开素材库')
  return item.file
}

export async function materialLayer(id: string, project: Project) {
  if (id.startsWith('custom-')) return importLayer(await personalFile(id), project, 0)
  const drawing = drawings.find((item) => item.id === id) ?? (await builtinFile(id))
  // Keep original raster bytes. Vectors are rendered once for a self-contained project.
  if ('file' in drawing && !drawing.file.endsWith('.svg')) {
    const response = await fetch(drawing.preview)
    if (!response.ok) throw Error('读取内置图片失败')
    const blob = await response.blob()
    const file = new File(
      [blob],
      drawing.name + drawing.file.slice(drawing.file.lastIndexOf('.')),
      { type: blob.type },
    )
    return importLayer(file, project, 0, 0.25)
  }
  return importLayer(await drawingFile(drawing), project, 0, 0.25)
}
