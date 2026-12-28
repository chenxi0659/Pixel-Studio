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
      const covered = {
        ...layer,
        crop: { x: 0.125, y: 0.125, width: 0.75, height: 0.75 },
        flipX: true,
        mask: 'ellipse' as const,
        rotation: 17,
        adjustments: { blur: 2, sharpness: 80 },
      }
      const region = { x: 13, y: 8, width: 64, height: 48 }
      const enlarged = await createImageBitmap(
        await renderPng({ ...project, layers: [covered] }, { width: 128, height: 96, region }),
      )
      const output = new OffscreenCanvas(128, 96).getContext('2d')!
      output.drawImage(enlarged, 0, 0)
      enlarged.close()
      const area = output.getImageData(0, 0, 128, 96).data
      results.push({
        digest: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', rgba))),
        corner: Array.from(ctx.getImageData(32, 24, 1, 1).data),
        areaDigest: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', area))),
        areaCentre: Array.from(output.getImageData(102, 80, 1, 1).data),
        areaCorner: Array.from(output.getImageData(0, 0, 1, 1).data),
      })
    }
    return results
  })
  expect(checks[0]).toEqual(checks[1])
  expect(checks[0].corner).toEqual([32, 48, 64, 255])
  expect(checks[0].areaCentre).toEqual([32, 48, 64, 255])
  expect(checks[0].areaCorner).toEqual([0, 0, 0, 0])
})

test('filters replace transparent silhouettes and preserve opaque image edges', async ({
  page,
}) => {
  await page.goto('/')
  const samples = await page.evaluate(async () => {
    const path = '/src/privacy.ts'
    const { protectedSource } = (await import(path)) as typeof import('../src/privacy')
    const renderer = '/tests/renderer.ts'
    const { importLayer, useEditor } = (await import(renderer)) as typeof import('./renderer')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillRect(12, 12, 1, 1)
    ctx.fillRect(31, 12, 1, 1)
    const file = new File(
      [await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)))],
      'dot.png',
      { type: 'image/png' },
    )
    const layer = await importLayer(file, useEditor.getState().project, 0)
    const result = []
    for (const opaque of [false, true]) {
      if (opaque) ctx.fillRect(0, 0, 32, 32)
      const img = new Image()
      img.src = canvas.toDataURL()
      await img.decode()
      for (const effect of ['blur', 'pixelate'] as const) {
        layer.redactions = [
          {
            effect,
            id: 'dot',
            kind: 'rect',
            rect: { x: 0, y: 0, width: 0.7, height: 1 },
            color: '#111111',
            brushSize: 20,
            strength: 8,
          },
        ]
        const out = protectedSource(layer, img) as HTMLCanvasElement
        result.push(
          [12, 13, 31, 0].map((x) => out.getContext('2d')!.getImageData(x, 12, 1, 1).data[3]),
        )
      }
    }
    return result
  })
  for (const [dot, near, outside] of samples.slice(0, 2)) {
    expect(dot).toBeGreaterThan(0)
    expect(dot).toBeLessThan(255)
    expect(Math.abs(dot - near)).toBeLessThanOrEqual(1)
    expect(outside).toBe(255)
  }
  for (const row of samples.slice(2)) expect(row).toEqual([255, 255, 255, 255])
})
