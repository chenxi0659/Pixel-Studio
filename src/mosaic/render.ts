import { previewFile } from '../assets'
import { shape } from '../render'
import { matchTiles, type RGB } from './match'

export interface MosaicOptions {
  shape: 'rect' | 'heart' | 'star' | 'circle'
  columns: number
  strength: number
  maxUses: number
  opacity: number
  size: number
}

function surface(width: number, height: number, read = false) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: read })
  if (!ctx || ctx.isContextLost()) throw Error('无法分配画布，请减小输出尺寸')
  ctx.imageSmoothingQuality = 'high'
  return ctx
}
function release(ctx: CanvasRenderingContext2D) {
  ctx.canvas.width = ctx.canvas.height = 0
}

function cover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
) {
  const iw = image.naturalWidth,
    ih = image.naturalHeight
  const sw = Math.min(iw, ih * ratio),
    sh = Math.min(ih, iw / ratio)
  ctx.drawImage(image, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h)
}

function clip(ctx: CanvasRenderingContext2D, mode: MosaicOptions['shape']) {
  const { width: w, height: h } = ctx.canvas
  ctx.translate(w / 2, h / 2)
  shape(ctx, mode, w, h)
  ctx.clip()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

// Supersample each cell to include partial boundary cells, excluding transparent pixels.
function averages(ctx: CanvasRenderingContext2D, side: number) {
  const { width, height } = ctx.canvas
  const data = ctx.getImageData(0, 0, width, height).data
  if (ctx.isContextLost()) throw Error('采样失败，请重新生成')
  const colors: (RGB | null)[] = []
  for (let y = 0; y < height; y += side) {
    for (let x = 0; x < width; x += side) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0
      for (let j = y; j < y + side; j++) {
        for (let i = 4 * (j * width + x); i < 4 * (j * width + x + side); i += 4) {
          const alpha = data[i + 3]
          r += data[i] * alpha
          g += data[i + 1] * alpha
          b += data[i + 2] * alpha
          a += alpha
        }
      }
      colors.push(a ? ([r / a, g / a, b / a] as RGB) : null)
    }
  }
  return colors
}

function plan(image: HTMLImageElement, options: MosaicOptions, preview: boolean) {
  const { columns, size } = options
  const ratio = image.naturalWidth / image.naturalHeight
  const rows = Math.max(1, Math.round(columns / ratio))
  if (rows > 128) throw Error('纵向超过 128 行，请降低列数或使用较宽的目标图片')
  const width = Math.max(1, Math.round(Math.min(1, ratio) * size))
  const height = Math.max(1, Math.round(Math.min(1, 1 / ratio) * size))
  if (width * height > 33554432) throw Error('输出超过 33554432 像素，请减小长边')
  const scale = preview ? Math.min(768 / size, 1) : 1
  const w = Math.round(width * scale),
    h = Math.round(height * scale)
  if (w < columns || h < rows) throw Error('目标图片比例过窄，请减小密度或更换目标图')
  const ctx = surface(columns * 8, rows * 8, true)
  try {
    const { width: sw, height: sh } = ctx.canvas
    // Clip with the actual output aspect ratio, even for non-square grid cells.
    ctx.scale(sw / width, sh / height)
    ctx.translate(width / 2, height / 2)
    shape(ctx, options.shape, width, height)
    ctx.clip()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(image, 0, 0, sw, sh)
    const target = averages(ctx, 8)
    if (!target.some(Boolean)) throw Error('目标轮廓内没有可见内容')
    return { w, h, rows, target, aspect: (ratio * rows) / columns }
  } finally {
    release(ctx)
  }
}

function pause() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

// File objects are immutable snapshots. Keep just the last crop's average;
// parameter tweaks and full-size exports need not decode the whole library again.
const samples = new WeakMap<File, { aspect: number; color: RGB }>()

async function readPhoto<T>(file: File, index: number, read: Parameters<typeof previewFile<T>>[1]) {
  try {
    return await previewFile(file, read)
  } catch (error) {
    const name = index < 0 ? '目标图' : '第 ' + (index + 1) + ' 张照片'
    const reason = error instanceof Error ? error.message : String(error)
    throw Error(
      name +
        '「' +
        file.name +
        '」读取失败，' +
        reason +
        '。请' +
        (index < 0 ? '重新选择目标图' : '清空后重新选择照片'),
    )
  }
}

export async function renderMosaic(
  target: File,
  photos: readonly File[],
  options: MosaicOptions,
  preview: boolean,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<Blob> {
  const { columns, opacity, size, strength, maxUses } = options
  if (
    ![columns, opacity, size, strength, maxUses].every(Number.isInteger) ||
    columns < 4 ||
    columns > 128 ||
    opacity < 0 ||
    opacity > 100 ||
    size < 256 ||
    size > 8192 ||
    strength < 0 ||
    strength > 100 ||
    maxUses < 0 ||
    maxUses > 16384 ||
    !['rect', 'star', 'heart', 'circle'].includes(options.shape)
  )
    throw Error('马赛克参数超出范围')
  if (
    !photos.length ||
    photos.length > 500 ||
    photos.reduce((total, file) => total + file.size, 0) > 512 * 1024 * 1024
  )
    throw Error('请选择 1–500 张照片，合计不超过 512 MiB')
  signal.throwIfAborted()
  progress('分析目标图片')
  const grid = await readPhoto(target, -1, async ({ image }) => plan(image, options, preview))
  const { w, h, rows, aspect } = grid
  const colors: RGB[] = []
  const sample = surface(16, 16, true)
  try {
    for (const [i, file] of photos.entries()) {
      signal.throwIfAborted()
      progress('分析照片 ' + (i + 1) + ' / ' + photos.length)
      const previous = samples.get(file)
      if (previous?.aspect === aspect) {
        colors.push(previous.color)
        continue
      }
      await readPhoto(file, i, async ({ image }) => {
        sample.clearRect(0, 0, 16, 16)
        cover(sample, image, 0, 0, 16, 16, aspect)
        const color = averages(sample, 16)[0]
        if (!color) throw Error('中央裁剪区完全透明')
        samples.set(file, { aspect, color })
        colors.push(color)
      })
    }
  } finally {
    release(sample)
  }
  signal.throwIfAborted()
  progress('匹配色彩')
  await pause()
  signal.throwIfAborted()
  const cells = matchTiles(colors, grid.target, columns, strength, maxUses)
  const groups = photos.map(() => [] as number[])
  cells.forEach((source, index) => {
    if (source >= 0) groups[source].push(index)
  })
  const ctx = surface(w, h)
  try {
    ctx.save()
    clip(ctx, options.shape)
    ctx.globalAlpha = opacity / 100
    // Decode one source at a time, render its crop once, then copy into integer
    // cell bounds in short batches. Memory does not grow with photo resolution × count.
    let drawn = 0
    const total = groups.reduce((sum, group) => sum + group.length, 0)
    progress('绘制照片 0 / ' + total)
    for (const [index, group] of groups.entries()) {
      if (!group.length) continue
      signal.throwIfAborted()
      const tile = surface(Math.ceil(w / columns), Math.ceil(h / rows))
      try {
        await readPhoto(photos[index], index, async ({ image }) =>
          cover(tile, image, 0, 0, tile.canvas.width, tile.canvas.height, aspect),
        )
        for (const cell of group) {
          signal.throwIfAborted()
          const col = cell % columns,
            row = Math.floor(cell / columns)
          const x = Math.round((col * w) / columns),
            y = Math.round((row * h) / rows)
          ctx.drawImage(
            tile.canvas,
            x,
            y,
            Math.round(((col + 1) * w) / columns) - x,
            Math.round(((row + 1) * h) / rows) - y,
          )
          if (++drawn % 256 === 0) {
            progress('绘制照片 ' + drawn + ' / ' + total)
            await pause()
          }
        }
        if (group.length < 256) progress('绘制照片 ' + drawn + ' / ' + total)
        if (ctx.isContextLost() || tile.isContextLost()) throw Error('绘制中断，请降低输出尺寸')
      } finally {
        release(tile)
      }
    }
    ctx.restore()
    signal.throwIfAborted()
    ctx.globalCompositeOperation = 'destination-in'
    await readPhoto(target, -1, async ({ image }) => ctx.drawImage(image, 0, 0, w, h))
    signal.throwIfAborted()
    progress('编码 PNG · ' + w + ' × ' + h)
    const blob = await new Promise<Blob | null>((resolve) =>
      ctx.canvas.toBlob(resolve, 'image/png'),
    )
    signal.throwIfAborted()
    if (!blob?.size || blob.type !== 'image/png' || ctx.isContextLost())
      throw Error('PNG 编码失败，请降低输出尺寸')
    return blob
  } finally {
    release(ctx)
  }
}
