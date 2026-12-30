import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import {
  createPresetDraft,
  editPresetWindow,
  presetGeometry,
  transformPreset,
  transformPresetImage,
} from '../src/core/preset'
import { layoutWindows } from '../src/core/presetEdit'
import type { Layer, PresetBackground, PresetDraft, Project, ProjectV3 } from '../src/model'

const board: ProjectV3 = { version: 3, width: 256, height: 160, layers: [] }
const clear = [0, 0, 0, 0]
const black = [0, 0, 0, 255]
const white = [255, 255, 255, 255]
const red = [255, 0, 0, 255]
const green = [0, 255, 0, 255]
const blue = [0, 0, 255, 255]
const yellow = [255, 255, 0, 255]

test.beforeEach(async ({ page }) => {
  await page.route('**/preset-render', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Preset pixels</title>',
    }),
  )
  await page.goto('/preset-render')
})

async function picture(page: Page, bands: number[][], width = 64) {
  const png = new PNG({ width, height: 64 })
  for (let y = 0; y < png.height; y++)
    for (let x = 0; x < width; x++)
      png.data.set(bands[Math.floor((x * bands.length) / width)], 4 * (y * width + x))
  return page.evaluate(
    async ({ board, bytes }) => {
      const path = '/tests/renderer.ts'
      const { importLayer }: typeof import('./renderer') = await import(path)
      const file = new File([new Uint8Array(bytes)], 'bands.png', { type: 'image/png' })
      const image = await importLayer(file, board, 0)
      if (!image.assetId) throw Error('Missing imported image')
      return { ...image, assetId: image.assetId }
    },
    { board, bytes: [...PNG.sync.write(png)] },
  )
}

function pair(left: Layer, right: Layer) {
  return createPresetDraft(
    [left, right],
    [
      { id: 'left', frame: { left: 16, top: 16, right: 48, bottom: 80 } },
      { id: 'right', frame: { left: 112, top: 16, right: 144, bottom: 80 } },
    ],
  )
}

function scene(
  draft: PresetDraft,
  background: PresetBackground = { kind: 'transparent' },
  opacity = 1,
): ProjectV3 {
  const layer: Layer = {
    id: 'parent',
    name: '预设',
    visible: true,
    opacity,
    ...presetGeometry(draft),
    preset: { ...draft, background },
  }
  return { ...board, layers: [layer] }
}

const at = (png: PNG, x: number, y: number) => {
  const offset = 4 * (png.width * y + x)
  return [...png.data.subarray(offset, offset + 4)]
}

// A probe without a fixed colour checks picker parity at a resampled edge or fine detail.
type Probe = [x: number, y: number, rgba?: number[]]
async function render(page: Page, project: Project, probes: Probe[] = []) {
  const { images, samples } = await page.evaluate(
    async ({ project, probes }) => {
      const renderer = '/tests/renderer.ts',
        picker = '/src/sampler.ts'
      const { renderImage }: typeof import('./renderer') = await import(renderer)
      const { createSampler }: typeof import('../src/sampler') = await import(picker)
      const sampler = createSampler()
      try {
        const images = []
        for (const scale of [1, 4]) {
          const blob = await renderImage(project, {
            width: project.width * scale,
            height: project.height * scale,
            format: 'png',
          })
          images.push([...new Uint8Array(await blob.arrayBuffer())])
        }
        return { images, samples: probes.map(([x, y]) => sampler.read(project, { x, y })) }
      } finally {
        sampler.dispose()
      }
    },
    { project, probes },
  )
  const decoded = images.map((bytes) => PNG.sync.read(Buffer.from(bytes)))
  for (const [index, png] of decoded.entries()) {
    const scale = index ? 4 : 1
    expect([png.width, png.height]).toEqual([project.width * scale, project.height * scale])
    for (const [i, [x, y, expected]] of probes.entries()) {
      const pixel = at(png, Math.floor((x + 0.5) * scale), Math.floor((y + 0.5) * scale))
      const label = `${scale}× (${x}, ${y})`
      if (scale === 1)
        expect(samples[i], label).toEqual({
          x,
          y,
          hex: '#' + Buffer.from(pixel.slice(0, 3)).toString('hex').toUpperCase(),
          alpha: pixel[3],
        })
      if (!expected) continue
      if (expected[3] === 0 || expected[3] === 255) expect(pixel, label).toEqual(expected)
      else {
        // Half opacity may round to 127 or 128 and costs one more level on unpremultiplication.
        const delta = pixel.map((v, c) => Math.abs(v - expected[c]))
        expect(Math.max(...delta), `${label}: ${pixel} vs ${expected}`).toBeLessThanOrEqual(2)
      }
    }
  }
  return decoded
}

test('3F 重排后极小裁剪与蒙版缩放相抵，取色和两档 PNG 均保留原图', async ({ page }) => {
  const images = [await picture(page, [red]), await picture(page, [green])]
  const extra = await picture(page, [red, blue, blue, green])
  const slots = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `slot${i}`,
      frame: { left: (300 * i) / count, top: 0, right: (300 * (i + 1)) / count, bottom: 100 },
    }))
  const preset = {
    ...createPresetDraft(images, slots(2)),
    scale: 0.05,
    background: { kind: 'transparent' } as const,
  }
  // The local crop alone overflows a JS number or a Canvas float, respectively.
  for (const [side, crop, innerZoom] of [
    [1e-300, 1e-307, 2e-300],
    [1, 1e-37, 2e-30],
  ]) {
    const source: Layer = {
      ...extra,
      width: side,
      height: side,
      mask: 'rect',
      innerZoom,
      crop: { x: 0.5, y: 0.5, width: crop, height: crop },
    }
    const windows = layoutWindows(preset, [...images, source], slots(3))
    await render(page, scene({ ...preset, windows }), [
      [2, 2, red],
      [7, 2, green],
      [10, 0, blue],
      [12, 2, blue],
      [14, 4, blue],
      [15, 2, clear],
    ])
  }
})

test('3D 窗口间隙显示三种背景，改窗保留原背景框，整体缩放平移时背景跟随', async ({ page }) => {
  const draft = pair(await picture(page, [white]), await picture(page, [black]))
  await render(page, scene(draft), [
    [32, 48, white],
    [64, 48, clear],
    [128, 48, black],
  ])
  await render(page, scene(draft, { kind: 'solid', color: '#00ff00' }), [
    [8, 48, clear],
    [32, 48, white],
    [64, 48, green],
    [128, 48, black],
  ])

  // A square asset in a 128×32 picture frame covers the 128×64 background with
  // the middle four bands. Both stretching and fitting by natural size give other colours.
  const bands = await picture(page, [black, black, red, green, blue, yellow, black, black])
  const bg: PresetBackground = {
    kind: 'image',
    image: { ...bands, width: 128, height: 32, x: -500, y: 500 },
  }
  const gap: Probe[] = [
    [56, 48, green],
    [104, 48, blue],
  ]
  await render(page, scene(draft, bg), [...gap, [24, 48, white], [128, 24, black]])
  const narrow = editPresetWindow(draft, 'left', 'w', { x: 24, y: 0 })
  const moved = editPresetWindow(narrow, 'right', 'move', { x: 0, y: 24 })
  const probes: Probe[] = [
    ...gap,
    [8, 48, clear],
    [24, 48, red],
    [44, 48, white],
    [128, 24, yellow],
    [128, 96, black],
    [64, 96, clear],
    [152, 48, clear],
  ]
  await render(page, scene(moved, bg), probes)
  const parent = transformPreset(moved, { x: 0, y: 0 }, 1.5, { x: 16, y: 0 })
  const projected: Probe[] = probes.map(([x, y, color]) => [16 + x * 1.5, y * 1.5, color])
  await render(page, scene(parent, bg), [...projected, [24, 48, clear]])
})

test('3D 父级半透明只作用于合成结果一次，保留子图自身透明度', async ({ page }) => {
  const draft = pair(await picture(page, [red]), {
    ...(await picture(page, [green])),
    opacity: 0.5,
  })
  await render(page, scene(draft, { kind: 'solid', color: '#000000' }, 0.5), [
    [32, 48, [255, 0, 0, 128]],
    [64, 48, [0, 0, 0, 128]],
    [128, 48, [0, 128, 0, 128]],
  ])
  await render(page, scene(draft, { kind: 'transparent' }, 0.5), [
    [32, 48, [255, 0, 0, 128]],
    [64, 48, clear],
    [128, 48, [0, 255, 0, 64]],
  ])
})

test('3D 大局部坐标抵消后取色和输出不变，半像素两侧归属准确', async ({ page }) => {
  const redImage = await picture(page, [red])
  const greenImage = await picture(page, [green])
  const offset = 900_000_000
  const draft = createPresetDraft(
    [redImage, greenImage],
    [0, 1].map((i) => ({
      id: `w${i}`,
      frame: {
        left: offset + 32 * i,
        right: offset + 32 * (i + 1),
        top: offset,
        bottom: offset + 32,
      },
    })),
  )
  const projected = { ...draft, x: -offset, y: -offset }
  await render(page, scene(projected), [
    [0, 0, red],
    [31, 31, red],
    [32, 0, green],
    [63, 31, green],
    [64, 16, clear],
  ])
  for (const shift of [0.499999, 0.5, 0.500001]) {
    const [png] = await render(page, scene({ ...projected, x: -offset + shift }), [[32, 16]])
    expect(at(png, 32, 16), `shift ${shift}`).toEqual(shift < 0.5 ? green : red)
  }
})

test('3D 仅移动右窗时纯色和图片背景左缘在 1.25× 保持不动', async ({ page }) => {
  const left = await picture(page, [red])
  const right = await picture(page, [green])
  const image = await picture(page, [blue])
  const draft = createPresetDraft(
    [left, right],
    [0, 1].map((i) => ({
      id: `w${i}`,
      frame: { left: 32 * i, right: 32 * (i + 1), top: 0, bottom: 32 },
    })),
  )
  const inset = editPresetWindow({ ...draft, x: 8.4 }, 'w0', 'w', { x: 10, y: 0 })
  const backgrounds: PresetBackground[] = [
    { kind: 'solid', color: '#0000ff' },
    { kind: 'image', image },
  ]
  for (const bg of backgrounds) {
    for (const x of [0, 0.01, 0.015]) {
      const project = scene(editPresetWindow(inset, 'w1', 'move', { x, y: 0 }), bg)
      const bytes = await page.evaluate(async (project) => {
        const path = '/tests/renderer.ts'
        const { renderImage }: typeof import('./renderer') = await import(path)
        const blob = await renderImage(project, { width: 320, height: 200 })
        return [...new Uint8Array(await blob.arrayBuffer())]
      }, project)
      const png = PNG.sync.read(Buffer.from(bytes))
      expect([at(png, 10, 20), at(png, 11, 20)], `${bg.kind} ${x}`).toEqual([clear, blue])
    }
  }
})

test('3D 小数平移和等比缩放后，四窗横竖共边与交点在两档 PNG 均无透明缝', async ({ page }) => {
  const a = await picture(page, [red]),
    b = await picture(page, [blue])
  const layers = [a, b, { ...b, id: 'c' }, { ...a, id: 'd' }]
  const draft = createPresetDraft(
    layers,
    layers.map(({ id }, i) => {
      const left = (i % 2) * 31,
        top = Math.floor(i / 2) * 31
      return { id, frame: { left, top, right: left + 31, bottom: top + 31 } }
    }),
  )
  // Shared boundaries are at (46.35, 47.65), fractional even at 4×.
  const parent = transformPreset(draft, { x: 0, y: 0 }, 1.25, { x: 7.6, y: 8.9 })
  const images = await render(page, scene(parent), [
    [44, 45, red],
    [48, 45, blue],
    [44, 49, blue],
    [48, 49, red],
    [46, 47],
  ])
  for (const png of images) {
    const scale = png.width / board.width
    for (let y = 10 * scale; y < 85 * scale; y++)
      for (let x = 9 * scale; x < 84 * scale; x++) {
        const alpha = png.data[4 * (png.width * y + x) + 3]
        if (alpha !== 255) throw Error(`${scale}× seam at (${x}, ${y}): alpha ${alpha}`)
      }
  }
})

test('3D 裁剪、翻转、旋转、调色、装饰与打码和普通图一致，放大保留相邻图原像素', async ({
  page,
}) => {
  const left: Layer = {
    ...(await picture(page, [red, [0, 192, 0, 255], [0, 0, 224, 255], yellow])),
    crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
    flipX: true,
    rotation: 90,
    mask: 'rect',
    innerX: 0.125,
    adjustments: { brightness: -50 },
    decoration: {
      borderWidth: 4,
      borderColor: '#ff00ff',
      shadow: true,
      shadowY: -16,
      shadowBlur: 0,
      shadowOpacity: 100,
    },
    redactions: [
      {
        id: 'cover',
        kind: 'rect',
        effect: 'solid',
        color: '#123456',
        strength: 16,
        brushSize: 40,
        rect: { x: 0.5, y: 0.375, width: 0.125, height: 0.25 },
      },
    ],
  }
  const stripes = await picture(
    page,
    Array.from({ length: 256 }, (_, i) => (i % 2 ? blue : red)),
    256,
  )
  const draft = createPresetDraft(
    [left, { ...stripes, width: 64 }],
    [
      { id: 'a', frame: { left: 16, top: 16, right: 80, bottom: 80 } },
      { id: 'b', frame: { left: 80, top: 16, right: 144, bottom: 80 } },
    ],
  )
  const narrow = editPresetWindow(draft, 'a', 'e', { x: -16, y: 0 })
  const shifted = transformPresetImage(narrow, 'b', { x: 0, y: 0 }, 1, { x: 8, y: 0 })
  const actual = await render(page, scene(shifted), [
    [18, 48, [255, 0, 255, 255]],
    [48, 32, [0, 0, 112, 255]],
    [48, 68, [0, 96, 0, 255]],
    [48, 48, [18, 52, 86, 255]],
    [72, 48, clear],
    [84, 48, clear],
    [96, 48],
    [148, 48, clear],
  ])
  const control = await render(page, { ...board, version: 2, layers: [draft.windows[0].image] })
  for (const [i, png] of actual.entries()) {
    const scale = png.width / board.width
    for (let y = 16 * scale; y < 80 * scale; y++) {
      const start = 4 * (png.width * y + 16 * scale),
        end = start + 4 * 48 * scale
      if (!png.data.subarray(start, end).equals(control[i].data.subarray(start, end)))
        throw Error(`${scale}× ordinary image differs inside the narrowed window on row ${y}`)
    }
  }
  // Four source columns per board pixel: a 1× intermediate would erase the alternating colours.
  for (let x = 96 * 4; x < 136 * 4; x++)
    expect(at(actual[1], x, 48 * 4)).toEqual(x % 2 ? blue : red)
})
