import { expect, it } from 'vitest'
import { visibleBounds } from './bounds'
import { collageLayout } from './collage'
import type { CollageOptions, Layer } from '../model'

const options: CollageOptions = {
  mode: 'horizontal',
  size: 40,
  gap: 5,
  margin: 3,
  fitBoard: true,
  unifyDecoration: false,
}
const picture = (id: string, changes: Partial<Layer> = {}): Layer => ({
  id,
  name: id,
  assetId: id,
  width: 40,
  height: 20,
  x: 0,
  y: 0,
  rotation: 0,
  visible: true,
  opacity: 1,
  ...changes,
})

it('makes equal-height images and leaves the specified gaps around asymmetric shadows', () => {
  const input = [
    picture('back', {
      decoration: { padding: 2, shadow: true, shadowX: 7, shadowY: -3, shadowBlur: 2 },
    }),
    picture('front', { width: 20, height: 40 }),
  ]
  const { layers, width, height } = collageLayout(input, options)
  expect([width, height]).toEqual([128, 62])
  expect(layers.map(({ id, x, y, width, height }) => [id, x, y, width, height])).toEqual([
    ['back', 45, 34, 80, 40],
    ['front', 115, 31, 20, 40],
  ])
  expect(input[0].width).toBe(40)
})

it('uses rotated width for a column and retains the source crop, flip and rotation', () => {
  const crop = { x: 0.2, y: 0, width: 0.5, height: 1 }
  const layers = [
    picture('turned', { rotation: 90, crop, flipX: true, width: 60, height: 30 }),
    picture('straight'),
  ]
  const result = collageLayout(layers, { ...options, mode: 'vertical' })
  expect([result.width, result.height]).toEqual([46, 111])
  expect(result.layers[0]).toMatchObject({
    width: 80,
    height: 40,
    x: 23,
    y: 43,
    rotation: 90,
    flipX: true,
  })
  expect(result.layers[0].crop).toBe(crop)
  expect(result.layers[1]).toMatchObject({ width: 40, height: 20, x: 23, y: 98 })
})

it('contains pictures within square cells in document order and reserves empty nine-grid cells', () => {
  const input = [picture('first'), picture('second', { width: 20, height: 40 })]
  const settings = { ...options, size: 64, margin: 6, gap: 4, fitBoard: false }
  const grid = collageLayout(input, { ...settings, mode: 'grid' })
  expect([grid.width, grid.height]).toEqual([144, 76])
  expect(grid.layers[0]).toMatchObject({ x: 38, y: 38, width: 64, height: 32 })
  expect(grid.layers[1]).toMatchObject({ x: 106, y: 38, width: 32, height: 64 })
  const nine = collageLayout(input, { ...settings, mode: 'nine' })
  expect([nine.width, nine.height]).toEqual([212, 212])
  expect(nine.layers).toEqual(grid.layers)
})

it('expands grid cells for decoration and inherits only the chosen frame and shadow settings', () => {
  const first = picture('first', {
    decoration: { radius: 4, borderWidth: 7, borderColor: '#ae2333', shadow: true, shadowX: 10 },
  })
  const second = picture('second', {
    decoration: {
      padding: 12,
      background: 'gradient',
      backgroundColor: '#bb5143',
      gradientAngle: 95,
    },
  })
  const original = collageLayout([first, second], { ...options, mode: 'grid' })
  const decorated = collageLayout([first, second], {
    ...options,
    mode: 'grid',
    unifyDecoration: true,
  })
  expect(decorated.layers[1].decoration).toMatchObject({
    radius: 4,
    borderWidth: 7,
    borderColor: '#ae2333',
    shadow: true,
    shadowX: 10,
    padding: 12,
    background: 'gradient',
    backgroundColor: '#bb5143',
    gradientAngle: 95,
  })
  expect(decorated.width).toBeGreaterThan(original.width)
  expect(second.decoration?.radius).toBeUndefined()
})

it('rejects invalid selections and input ranges but accepts large layouts', () => {
  const pictures = Array.from({ length: 10 }, (_, index) => picture(String(index), { height: 40 }))
  expect(() => collageLayout([picture('grouped', { groupId: 'g' }), pictures[0]], options)).toThrow(
    '未成组',
  )
  expect(() => collageLayout([picture('flat', { width: 0 }), pictures[0]], options)).toThrow('尺寸')
  expect(() => collageLayout(pictures, { ...options, mode: 'nine' })).toThrow('9 张')
  expect(() => collageLayout(pictures, { ...options, gap: 1.2 })).toThrow('整数')
  expect(collageLayout(pictures, { ...options, size: 2048 }).width).toBeGreaterThan(8192)
  const grid = collageLayout(pictures.slice(0, 9), { ...options, mode: 'nine', size: 2048 })
  expect(grid.width * grid.height).toBeGreaterThan(33554432)
})

for (const mode of ['heart', 'star'] as const) {
  it(
    mode + ' preserves edited sources, spacing and outer margins including asymmetric shadows',
    () => {
      const photos = Array.from({ length: 21 }, (_, i) =>
        picture(String(i), {
          rotation: i * 17,
          flipX: i % 2 === 1,
          crop: { x: 0.1, y: 0, width: 0.8, height: 1 },
          decoration: { padding: 4, shadow: true, shadowX: 9, shadowY: -4, shadowBlur: 2 },
        }),
      )
      const config = { ...options, mode }
      const { width, height, layers } = collageLayout(photos, config)
      const boxes = layers.map((layer, i) => {
        expect(layer.id).toBe(photos[i].id)
        expect(layer.crop).toBe(photos[i].crop)
        expect(layer.rotation).toBe(photos[i].rotation)
        const b = visibleBounds(layer)
        const x = layer.x + b.left,
          y = layer.y + b.top
        return { x, y, right: x + b.width, bottom: y + b.height }
      })
      expect(Math.min(...boxes.map((b) => b.x))).toBeCloseTo(options.margin)
      expect(Math.min(...boxes.map((b) => b.y))).toBeCloseTo(options.margin)
      expect(width - Math.max(...boxes.map((b) => b.right))).toBeLessThan(options.margin + 1)
      for (const [i, a] of boxes.entries()) {
        expect(a.right).toBeLessThanOrEqual(width - options.margin + 1e-7)
        expect(a.bottom).toBeLessThanOrEqual(height - options.margin + 1e-7)
        for (const b of boxes.slice(i + 1))
          expect(
            Math.max(a.x - b.right, b.x - a.right, a.y - b.bottom, b.y - a.bottom),
          ).toBeGreaterThanOrEqual(options.gap - 1e-7)
      }
      const large = collageLayout(photos, { ...config, size: 2048 })
      expect(large.width * large.height).toBeGreaterThan(33554432)
    },
  )
}
