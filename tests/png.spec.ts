import { test, expect } from '@playwright/test'

test.use({ deviceScaleFactor: 1.5 })
test('4K PNG matches at three zoom levels, clips to artboard and preserves transparency', async ({
  page,
}) => {
  await page.route('**/renderer-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Renderer test</title>',
    }),
  )
  await page.goto('/renderer-test')
  const results = await page.evaluate(async () => {
    const from = async (path: string) => import(path)
    const { useEditor } = (await from('/src/core/store.ts')) as typeof import('../src/core/store')
    const { renderPng } = (await from('/src/export/png.ts')) as typeof import('../src/export/png')
    const { importLayer } = (await from('/src/assets/index.ts')) as typeof import('../src/assets')
    const e = useEditor.getState()
    e.resize(3840, 2160)
    async function solid(width: number, height: number, color: string) {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)))
      return importLayer(
        new File([blob], color + '.png', { type: 'image/png' }),
        useEditor.getState().project,
        0,
      )
    }
    const red = await solid(40, 20, 'red')
    const green = await solid(23, 49, 'lime')
    const blue = await solid(18, 34, 'blue')
    e.add([
      { ...red, x: 50, y: 80, rotation: 90, width: 80 },
      { ...green, x: 1, y: 1 },
      { ...blue, x: 3900, y: 60 },
    ])
    const result = []
    for (const zoom of [0.25, 1, 2, 1]) {
      if (result.length === 3) e.resize(317, 193)
      e.setView({ zoom, x: -104 * zoom, y: 530 })
      const state = useEditor.getState()
      const blob = await renderPng(state.project)
      const bmp = await createImageBitmap(blob)
      const canvas = new OffscreenCanvas(bmp.width, bmp.height)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bmp, 0, 0)
      const pixels = ctx.getImageData(0, 0, bmp.width, bmp.height).data
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)))
      const sample = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      result.push({
        digest,
        type: blob.type,
        width: bmp.width,
        height: bmp.height,
        stable: state === useEditor.getState(),
        corner: sample(0, 0),
        red: sample(50, 47),
        empty: sample(65, 80),
        blue: pixels.some((channel, i) => i % 4 === 2 && channel !== 0),
      })
      bmp.close()
    }
    return result
  })
  expect(results[0]).toEqual(results[1])
  expect(results[0]).toEqual(results[2])
  expect(results[0]).toMatchObject({ width: 3840, height: 2160 })
  expect(results[3]).toMatchObject({ width: 317, height: 193 })
  for (const result of results)
    expect(result).toMatchObject({
      stable: true,
      type: 'image/png',
      corner: [0, 255, 0, 255],
      red: [255, 0, 0, 255],
      empty: [0, 0, 0, 0],
      blue: false,
    })
})
