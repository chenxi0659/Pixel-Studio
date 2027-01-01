import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'

test('超宽马赛克可取消分块导出并重试，跨块和扫描行保持颜色与透明度', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/mosaic/render.ts'
    const { renderMosaic } = (await import(path)) as typeof import('../src/mosaic/render')
    const file = async (name: string, fill: string, target = false) => {
      const c = document.createElement('canvas')
      c.width = target ? 400 : 20
      c.height = 20
      const ctx = c.getContext('2d')!
      ctx.fillStyle = fill
      ctx.fillRect(0, 0, c.width, c.height)
      if (target) {
        ctx.clearRect(200, 0, 200, 20)
        ctx.fillStyle = 'rgba(200,0,0,0.5)'
        ctx.fillRect(200, 0, 200, 20)
      }
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject(Error('PNG')))),
      )
      return new File([blob], name + '.png', { type: 'image/png' })
    }
    const target = await file('target', '#0000c8', true)
    const photos = [await file('red', '#f00'), await file('blue', '#00f')]
    const options = {
      shape: 'rect',
      columns: 20,
      size: 18000,
      strength: 100,
      opacity: 100,
      maxUses: 0,
    } as const
    const original = HTMLCanvasElement.prototype.getContext
    let peakArea = 0
    HTMLCanvasElement.prototype.getContext = new Proxy(original, {
      apply(fn, canvas, args) {
        peakArea = Math.max(peakArea, canvas.width * canvas.height)
        return Reflect.apply(fn, canvas, args)
      },
    })
    try {
      const stop = new AbortController()
      let cancelled = false
      try {
        await renderMosaic(target, photos, options, false, stop.signal, (message) => {
          if (message.startsWith('分块导出')) stop.abort()
        })
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
        cancelled = stop.signal.aborted
      }
      const blob = await renderMosaic(
        target,
        photos,
        options,
        false,
        new AbortController().signal,
        () => {},
      )
      return { cancelled, peakArea, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())) }
    } finally {
      HTMLCanvasElement.prototype.getContext = original
    }
  })
  expect(result.cancelled).toBe(true)
  expect(result.peakArea).toBeLessThanOrEqual(4096 * 512)
  const { width, height, data } = PNG.sync.read(Buffer.from(result.bytes))
  expect([width, height]).toEqual([18000, 900])
  // The 4 MiB strip holds 58 scanlines at this width. Include the final partial strip.
  for (const y of [0, 57, 58, 115, 116, 869, 870, 899]) {
    for (const x of [0, 899, 900, 4095, 4096, 8191, 8192, 12287, 12288, 16383, 16384, 17999]) {
      const offset = (y * width + x) * 4
      expect([...data.subarray(offset, offset + 4)], `(${x}, ${y})`).toEqual(
        x < 9000 ? [0, 0, 255, 255] : [255, 0, 0, 128],
      )
    }
  }
})

test('极宽目标的预览至少一行，无法编码的 PNG 尺寸在分析照片前提示', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/mosaic/render.ts'
    const { renderMosaic } = (await import(path)) as typeof import('../src/mosaic/render')
    const canvas = document.createElement('canvas')
    canvas.width = 2000
    canvas.height = 1
    canvas.getContext('2d')!.fillRect(0, 0, 2000, 1)
    const file = new File(
      [await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)))],
      'strip.png',
      { type: 'image/png' },
    )
    const options = {
      shape: 'rect',
      columns: 4,
      size: 4000,
      strength: 100,
      maxUses: 0,
      opacity: 100,
    } as const
    const signal = new AbortController().signal
    const sizes = []
    for (const preview of [true, false]) {
      const result = await createImageBitmap(
        await renderMosaic(file, [file], options, preview, signal, () => {}),
      )
      sizes.push([result.width, result.height])
      result.close()
    }
    const events: string[] = []
    let error = ''
    try {
      await renderMosaic(file, [file], { ...options, size: 2 ** 31 }, true, signal, (message) =>
        events.push(message),
      )
    } catch (e) {
      error = String(e)
    }
    return { sizes, error, events }
  })
  expect(result.sizes).toEqual([
    [768, 1],
    [4000, 2],
  ])
  expect(result.events).toEqual(['分析目标图片'])
  expect(result.error).toContain('尺寸超出 PNG 格式范围')
  expect(result.error).not.toContain('读取失败')
})
