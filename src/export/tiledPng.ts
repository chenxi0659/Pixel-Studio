import { crc32 } from '../crc32'

function chunk(type: string, bytes: Uint8Array = new Uint8Array(0)) {
  const result = new Uint8Array(12 + bytes.length)
  const view = new DataView(result.buffer)
  view.setUint32(0, bytes.length)
  result.set(new TextEncoder().encode(type), 4)
  result.set(bytes, 8)
  view.setUint32(8 + bytes.length, crc32(result.subarray(4, -4)))
  return result
}

export type ExportTask = { signal: AbortSignal; progress: (percent: number) => void }

// Keep one strip of unfiltered RGBA scanlines and one scratch tile. A single
// zlib stream spans all IDAT chunks, even across horizontal tile boundaries.
export async function tiledPng(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, x: number, y: number) => void,
  task?: ExportTask,
) {
  if (Math.max(width, height) > 0x7fffffff) throw Error('尺寸超出 PNG 格式范围')
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 6], 8)
  const stride = width * 4 + 1
  const rows = Math.min(512, Math.max(1, Math.floor(4194304 / stride)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(width, 4096)
  canvas.height = Math.min(height, rows)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('无法创建 PNG 分块缓冲')
  const stream = new CompressionStream('deflate')
  const writer = stream.writable.getWriter()
  const data = stream.readable.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array<ArrayBuffer>>({
      transform(bytes, controller) {
        controller.enqueue(chunk('IDAT', bytes))
      },
    }),
  )
  const compressed = new Response(data).blob()
  // Observe downstream failures even if a write is still pending.
  void compressed.catch(() => {})
  try {
    let lastYield = performance.now()
    task?.progress(0)
    for (let y = 0; y < height; y += rows) {
      const h = Math.min(rows, height - y)
      // Extremely wide scanlines need no intermediate array. Emit one
      // filter byte per row and stream tile segments in left-to-right order.
      const strip = rows === 1 ? null : new Uint8Array(stride * h)
      if (!strip) await writer.write(new Uint8Array(1))
      for (let x = 0; x < width; x += canvas.width) {
        task?.signal.throwIfAborted()
        const w = Math.min(width - x, canvas.width)
        ctx.save()
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        draw(ctx, x, y)
        ctx.restore()
        const pixels = ctx.getImageData(0, 0, w, h).data
        if (ctx.isContextLost()) throw Error('PNG 分块合成失败，请减小尺寸')
        if (!strip) await writer.write(new Uint8Array(pixels.buffer))
        else
          for (let i = 0; i < h; i++)
            strip.set(pixels.subarray(i * w * 4, (i + 1) * w * 4), i * stride + 1 + x * 4)
        if (performance.now() - lastYield > 30) {
          task?.progress(Math.floor((100 * y) / height))
          await new Promise((resolve) => setTimeout(resolve, 0))
          lastYield = performance.now()
        }
      }
      if (strip) await writer.write(strip)
    }
    task?.signal.throwIfAborted()
    await writer.close()
    return new Blob(
      [
        new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header),
        await compressed,
        chunk('IEND'),
      ],
      { type: 'image/png' },
    )
  } catch (error) {
    await writer.abort(error).catch(() => {})
    throw error
  } finally {
    canvas.width = canvas.height = 0
  }
}
