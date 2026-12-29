import { expect, test } from '@playwright/test'
import type { Layer, PresetMask, ProjectV3 } from '../src/model'

test.use({ deviceScaleFactor: 1.5 })

test('窗口移出视口后背景仍参与预览与选中导出，缓冲丢失不影响下一层', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/preset-canvas', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Preset canvas</title>',
    }),
  )
  await page.goto('/preset-canvas')
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const { importLayer, renderImage, useEditor }: typeof import('./renderer') =
      await load('/tests/renderer.ts')
    const { mountWorkspace }: typeof import('../src/canvas/engine') =
      await load('/src/canvas/engine.ts')
    const {
      createPresetDraft,
      editPresetWindow,
      presetGeometry,
    }: typeof import('../src/core/preset') = await load('/src/core/preset.ts')
    const { createSampler }: typeof import('../src/sampler') = await load('/src/sampler.ts')
    const host = document.createElement('div')
    host.style.cssText = 'width:320px;height:200px;position:relative'
    document.body.append(host)
    let warning = false
    const dispose = mountWorkspace(host, (missing) => {
      warning = missing
    })
    const get = useEditor.getState
    const board: ProjectV3 = { version: 3, width: 160, height: 100, layers: [] }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(0, 0, 32, 32)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)))
    const next = await importLayer(new File([blob], 'blue.png', { type: 'image/png' }), board, 0)
    next.x = 136
    next.y = 50
    let draft = createPresetDraft(
      [
        { ...next, id: 'a' },
        { ...next, id: 'b' },
      ],
      [
        { id: 'left', frame: { left: 20, top: 20, right: 60, bottom: 80 } },
        { id: 'right', frame: { left: 60, top: 20, right: 100, bottom: 80 } },
      ],
    )
    // A far-away control centre loses whole pixels when rounded by Canvas. The
    // background still spans exactly [27,107) in the preview and selection.
    for (const id of ['right', 'left'])
      draft = editPresetWindow(draft, id, 'move', { x: 500_000_007, y: 0 })
    const preset: PresetMask = { ...draft, x: 7, background: { kind: 'solid', color: '#ff0000' } }
    const parent: Layer = {
      ...presetGeometry(preset),
      preset,
      id: 'mask',
      name: '预设',
      visible: true,
      opacity: 0.5,
    }
    const project = { ...board, layers: [parent, next] }
    get().loadProject(project)
    const screen = host.querySelector<HTMLCanvasElement>('.lower-canvas')!.getContext('2d')!
    const frame = async () => {
      get().setView({ x: 16, y: 12, zoom: 1 })
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const at = (x: number) =>
        Array.from(
          screen.getImageData((x + 16) * devicePixelRatio, 62 * devicePixelRatio, 1, 1).data,
        )
      return {
        bg: at(48),
        first: at(28),
        last: at(106),
        next: at(136),
        warning,
        alpha: screen.globalAlpha,
      }
    }
    const initial = await frame()
    const sampler = createSampler()
    const selected = () => renderImage(project, { selectedIds: ['mask'], width: 160, height: 120 })
    const proto = CanvasRenderingContext2D.prototype
    const original = proto.isContextLost
    const lost: HTMLCanvasElement[] = []
    proto.isContextLost = function () {
      if (this.canvas.width === 120 || this.canvas.width === 80) {
        lost.push(this.canvas)
        return true
      }
      return original.call(this)
    }
    try {
      const failed = await frame()
      let samplingError = ''
      try {
        sampler.read(project, { x: 48, y: 50 })
      } catch (error) {
        samplingError = String(error)
      }
      const exportError = await renderImage(project).then(() => '', String)
      proto.isContextLost = original
      const recovered = await frame()
      const pixel = sampler.read(project, { x: 48, y: 50 })
      const bitmap = await createImageBitmap(await selected())
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const edges = [
        [0, 0],
        [159, 119],
      ].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
      return {
        initial,
        failed,
        recovered,
        pixel,
        edges,
        samplingError,
        exportError,
        released: lost.length >= 3 && lost.every((c) => !c.width && !c.height),
      }
    } finally {
      proto.isContextLost = original
      sampler.dispose()
      dispose()
      host.remove()
    }
  })
  expect(errors).toEqual([])
  expect(result.samplingError).toContain('预设蒙版缓冲')
  expect(result.exportError).toContain('预设蒙版缓冲')
  expect(result.released).toBe(true)
  expect(result.pixel).toMatchObject({ hex: '#FF0000', alpha: 128 })
  expect(result.edges).toEqual([
    [255, 0, 0, 128],
    [255, 0, 0, 128],
  ])
  // Readback can switch Canvas from GPU to CPU blending over the checkerboard.
  result.recovered.bg.forEach((value, i) => {
    expect(Math.abs(value - result.initial.bg[i])).toBeLessThanOrEqual(1)
  })
  expect(result.recovered.warning).toBe(false)
  expect(result.initial.warning).toBe(false)
  expect(result.initial.bg[0]).toBeGreaterThan(result.initial.bg[1] + 100)
  expect(result.initial.first[0]).toBeGreaterThan(result.initial.first[1] + 100)
  expect(result.initial.last[0]).toBeGreaterThan(result.initial.last[1] + 100)
  expect(result.failed.bg[1]).toBeGreaterThan(230)
  expect(result.failed.warning).toBe(true)
  for (const state of [result.initial, result.failed, result.recovered]) {
    expect(state.next).toEqual([0, 0, 255, 255])
    expect(state.alpha).toBe(1)
  }
})
