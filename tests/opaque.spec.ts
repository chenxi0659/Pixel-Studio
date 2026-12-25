import { test, expect } from '@playwright/test'
test('covered source pixels cannot influence nearby filters or the composited PNG', async ({
  page,
}) => {
  await page.route('**/opaque-check', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Opaque test</title>' }),
  )
  await page.goto('/opaque-check')
  const checks = await page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { importLayer, renderPng, useEditor } = (await import(
      path
    )) as typeof import('./renderer')
    const project = { ...useEditor.getState().project, width: 128, height: 96 }
    const results = []
    for (const color of ['red', 'blue']) {
      const input = document.createElement('canvas')
      input.width = 128
      input.height = 96
      const ctx = input.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 128, 96)
      ctx.fillStyle = color
      ctx.fillRect(32, 24, 64, 48)
      const file = new File(
        [await new Promise<Blob>((resolve) => input.toBlob((b) => resolve(b!)))],
        'secret.png',
        { type: 'image/png' },
      )
      const layer = await importLayer(file, project, 0)
      const options = { color: '#203040', strength: 10, brushSize: 20 }
      layer.redactions = [
        {
          ...options,
          id: 'pixel',
          effect: 'pixelate',
          kind: 'rect',
          rect: { x: 0, y: 0, width: 1, height: 1 },
        },
        {
          ...options,
          id: 'cover',
          effect: 'solid',
          kind: 'rect',
          rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
        },
        {
          ...options,
          id: 'blur',
          effect: 'blur',
          kind: 'brush',
          points: [
            { x: 0, y: 0.25 },
            { x: 1, y: 0.25 },
          ],
        },
      ]
      const image = await createImageBitmap(await renderPng({ ...project, layers: [layer] }))
      ctx.clearRect(0, 0, 128, 96)
      ctx.drawImage(image, 0, 0)
      image.close()
      const rgba = ctx.getImageData(0, 0, 128, 96).data
      results.push({
        digest: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', rgba))),
        corner: Array.from(ctx.getImageData(32, 24, 1, 1).data),
      })
    }
    return results
  })
  expect(checks[0]).toEqual(checks[1])
  expect(checks[0].corner).toEqual([32, 48, 64, 255])
})
