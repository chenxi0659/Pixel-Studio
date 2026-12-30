import { expect, test } from '@playwright/test'
import type { Layer, ProjectV2 } from '../src/model'

test('preset source mapping matches the editor and detached PNG preserves covered pixels', async ({
  page,
}) => {
  await page.route('**/preset-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Preset geometry</title>',
    }),
  )
  await page.goto('/preset-test')
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const preset: typeof import('../src/core/preset') = await load('/src/core/preset.ts')
    const { sourceToLocal, localToScene }: typeof import('../src/canvas/privacy') =
      await load('/src/canvas/privacy.ts')
    const { drawProject }: typeof import('../src/composite') = await load('/src/composite.ts')
    const { importLayer, renderPng, useEditor }: typeof import('./renderer') =
      await load('/tests/renderer.ts')
    const state = useEditor.getState()
    const project: ProjectV2 = { version: 2, width: 480, height: 400, layers: [] }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#dd2244'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#009955'
    ctx.fillRect(64, 0, 64, 128)
    ctx.fillStyle = '#3366cc'
    ctx.fillRect(0, 64, 64, 64)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!)))
    const original = await importLayer(
      new File([blob], 'source.png', { type: 'image/png' }),
      project,
      0,
    )
    const source: Layer = {
      ...original,
      width: 96,
      height: 64,
      rotation: 90,
      flipX: true,
      crop: { x: 0.125, y: 0.25, width: 0.5, height: 0.625 },
      mask: 'rect',
      innerX: 0.125,
      innerY: -0.125,
      innerZoom: 1.25,
      redactions: [
        {
          id: 'r',
          kind: 'rect',
          effect: 'solid',
          color: '#112233',
          brushSize: 40,
          strength: 16,
          rect: { x: 0.375, y: 0.5, width: 0.125, height: 0.125 },
        },
      ],
    }
    const slots = [
      { id: 'left', frame: { left: 0, top: 0, right: 64, bottom: 96 } },
      { id: 'right', frame: { left: 76, top: 0, right: 140, bottom: 96 } },
    ]
    const create = (picture: Layer) =>
      preset.transformPreset(
        preset.createPresetDraft([picture, { ...original, id: 'second' }], slots),
        { x: 0, y: 0 },
        2,
        { x: 128, y: 80 },
      )
    let maxError = 0
    for (const angle of [-31.7, 90, 207, 999999990]) {
      const innerZoom = angle === 999999990 ? 8 : source.innerZoom
      const draft = create({ ...source, rotation: angle, maskAngle: 61, flipY: true, innerZoom })
      const image = draft.windows[0].image
      const matrix = new DOMMatrix()
        .translate(draft.x, draft.y)
        .scale(draft.scale)
        .multiply(new DOMMatrix(localToScene(image)))
        .multiply(new DOMMatrix(sourceToLocal(image)))
      for (const uv of [
        { x: 0.1, y: 0.2 },
        { x: 0.5, y: 0.5 },
        { x: 1, y: 0 },
      ]) {
        const expected = matrix.transformPoint(uv)
        const actual = preset.presetSourceToProject(draft, 'left', uv)
        maxError = Math.max(maxError, Math.hypot(actual.x - expected.x, actual.y - expected.y))
      }
    }

    // Reference: apply the parent and a narrower window around the ordinary image renderer.
    const draft = preset.editPresetWindow(create(source), 'left', 'w', { x: 8, y: 0 })
    const { frame, image } = draft.windows[0]
    canvas.width = project.width
    canvas.height = project.height
    ctx.save()
    ctx.translate(draft.x, draft.y)
    ctx.scale(draft.scale, draft.scale)
    ctx.beginPath()
    ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top)
    ctx.clip()
    drawProject(ctx, { ...project, layers: [image] })
    ctx.restore()
    const pixels = () => ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const before = pixels()
    const parent: Layer = {
      id: 'parent',
      name: '预设',
      visible: true,
      opacity: 1,
      ...preset.presetGeometry(draft),
      preset: { ...draft, background: { kind: 'transparent' } },
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawProject(ctx, { ...project, version: 3, layers: [parent] })
    const composed = pixels()
    const detached = preset.detachPresetImage(draft, 'left')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawProject(ctx, { ...project, layers: [detached] })
    const released = pixels()
    const png = await renderPng({ ...project, layers: [detached] })
    const bitmap = await createImageBitmap(png)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const after = pixels()
    let firstDifference
    let visible = 0,
      changed = 0,
      revealed = 0,
      covered = 0
    for (let i = 0; i < before.length; i += 4) {
      if (!before[i + 3]) {
        if (after[i + 3]) revealed++
        continue
      }
      visible++
      if (before[i] === 17 && before[i + 1] === 34 && before[i + 2] === 51) covered++
      if (
        before.subarray(i, i + 4).some((v, channel) => {
          const j = i + channel
          return composed[j] !== v || released[j] !== v || after[j] !== v
        })
      ) {
        firstDifference ??= {
          x: (i / 4) % canvas.width,
          y: Math.floor(i / 4 / canvas.width),
          before: Array.from(before.subarray(i, i + 4)),
          composed: Array.from(composed.subarray(i, i + 4)),
          released: Array.from(released.subarray(i, i + 4)),
          after: Array.from(after.subarray(i, i + 4)),
        }
        changed++
      }
    }

    // A 10 px border becomes 1 px after a 10:1 reduction. Keeping it at 10 would hide the image.
    const decorated = preset.createPresetDraft(
      [
        {
          ...original,
          decoration: { borderWidth: 10, radius: 20, shadow: true, shadowBlur: 10, shadowY: 20 },
        },
        { ...original, id: 'second' },
      ],
      [
        { id: 'a', frame: { left: 0, top: 0, right: 100, bottom: 100 } },
        { id: 'b', frame: { left: 100, top: 0, right: 200, bottom: 100 } },
      ],
    )
    const small = preset.transformPreset(decorated, { x: 0, y: 0 }, 0.1, { x: 20, y: 20 })
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.save()
    ctx.translate(small.x, small.y)
    ctx.scale(small.scale, small.scale)
    drawProject(ctx, { ...project, layers: [small.windows[0].image] })
    ctx.restore()
    const reference = ctx.getImageData(15, 15, 20, 20).data
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawProject(ctx, { ...project, layers: [preset.detachPresetImage(small, 'a')] })
    const actual = ctx.getImageData(15, 15, 20, 20).data
    const innerPixel = Array.from(ctx.getImageData(22, 22, 1, 1).data)
    function unmaskedPixel(innerZoom: number, borderWidth: number, padding = 0, point = 49) {
      const unmasked = preset.createPresetDraft(
        [
          { ...original, mask: 'rect', innerZoom, decoration: { borderWidth, padding } },
          { ...original, id: 'second' },
        ],
        decorated.windows,
      )
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      drawProject(ctx, { ...project, layers: [preset.detachPresetImage(unmasked, 'a')] })
      return Array.from(ctx.getImageData(point, point, 1, 1).data)
    }
    return {
      decorationDifference: Math.max(...actual.map((v, i) => Math.abs(v - reference[i]))),
      innerPixel,
      unmaskedPixel: unmaskedPixel(0.1, 10, 0, 47),
      // Keep the same resampling of the four-colour source in the borderless control.
      centres: [unmaskedPixel(0.14, 49), unmaskedPixel(0.1, 49, 0.1)],
      controls: [unmaskedPixel(0.14, 0), unmaskedPixel(0.1, 0, 0.1)],
      maxError,
      visible,
      changed,
      firstDifference,
      revealed,
      covered,
      unchanged: state === useEditor.getState(),
    }
  })
  expect(result.maxError).toBeLessThan(1e-6)
  expect(result.visible).toBe(112 * 192)
  expect(result.covered).toBeGreaterThan(1000)
  expect(result.revealed).toBeGreaterThan(1000)
  expect(result.changed, JSON.stringify(result.firstDifference)).toBe(0)
  expect(result.innerPixel).toEqual([221, 34, 68, 255])
  expect(result.unmaskedPixel).toEqual(result.innerPixel)
  expect(result.centres).toEqual(result.controls)
  expect(result.decorationDifference).toBeLessThanOrEqual(1)
  expect(result.unchanged).toBe(true)
})
