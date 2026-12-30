import { catalog, type Drawing } from './catalog'

const sources = import.meta.glob<string>('./drawings/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

// No fetch, shared bitmap cache or canvas allocation when browsing.
export const drawings = catalog.map((entry) => ({
  ...entry,
  preview:
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sources[`./drawings/${entry.id}.svg`]),
}))

export function encodePng(image: HTMLImageElement, scale = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  return new Promise<Blob>((resolve, reject) => {
    const context = canvas.getContext('2d')
    if (!context) throw Error('无法创建素材画布')
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(Error('素材编码失败'))
    }, 'image/png')
  }).finally(() => {
    canvas.width = canvas.height = 0
  })
}

export async function drawingFile(drawing: Drawing & { preview: string }) {
  const image = new Image()
  image.src = drawing.preview
  await image.decode()
  if (
    !image.naturalWidth ||
    !image.naturalHeight ||
    Math.max(image.naturalWidth, image.naturalHeight) > 2048
  )
    throw Error('内置图案尺寸无效')
  return new File([await encodePng(image)], drawing.name + '.png', { type: 'image/png' })
}
