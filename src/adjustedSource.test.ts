import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { protectedSource, releaseProtected } from './privacy'
import type { Layer } from './model'

const image = { naturalWidth: 24, naturalHeight: 16 } as HTMLImageElement
const layer: Layer = {
  id: 'first',
  assetId: 'source',
  name: 'source',
  width: 24,
  height: 16,
  x: 12,
  y: 8,
  rotation: 0,
  opacity: 1,
  visible: true,
}
const adjustments = { brightness: 30, contrast: -10, saturation: 5 }
let filters: string[]
beforeEach(() => {
  filters = []
  vi.stubGlobal('document', {
    getElementById: () => ({}),
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          canvas,
          filter: 'none',
          isContextLost: () => false,
          clearRect: vi.fn(),
          save: vi.fn(),
          restore() {
            this.filter = 'none'
          },
          drawImage() {
            filters.push(this.filter)
          },
        }),
      }
      return canvas
    },
  })
})
afterEach(() => {
  releaseProtected(image)
  vi.unstubAllGlobals()
})

it('bypasses neutral filters and disposes the surface on reset', () => {
  const neutral = { brightness: 0, contrast: 0, saturation: 0 }
  expect(protectedSource(layer, image)).toBe(image)
  const result = protectedSource({ ...layer, adjustments }, image)
  expect(protectedSource({ ...layer, adjustments: neutral }, image)).toBe(image)
  expect(result.width).toBe(0)
  expect(filters).toEqual(['brightness(130%) contrast(90%) saturate(105%)'])
})

it('reuses the surface during a gesture without mutating sibling layers of the same asset', () => {
  const first = { ...layer, adjustments }
  const canvas = protectedSource(first, image)
  const sibling = protectedSource({ ...first, id: 'copy' }, image)
  expect(sibling).not.toBe(canvas)
  expect(protectedSource({ ...first, x: 90, adjustments: { ...adjustments } }, image)).toBe(canvas)
  const changed = { ...first, adjustments: { ...adjustments, brightness: 0 } }
  expect(protectedSource(changed, image)).toBe(canvas)
  expect(protectedSource({ ...first, id: 'copy' }, image)).toBe(sibling)
  expect(filters).toHaveLength(3)
  expect(filters[2]).toBe('brightness(100%) contrast(90%) saturate(105%)')
  releaseProtected(image)
  expect([canvas.width, sibling.width]).toEqual([0, 0])
})

it('invalidates the cached pixels when sharpness or blur changes', () => {
  const first = { ...layer, adjustments: { sharpness: 25, blur: 2 } }
  const canvas = protectedSource(first, image)
  expect(filters).toContain('url(#ps-sharpness-25)')
  expect(filters.at(-1)).toBe('blur(2px)')
  filters.length = 0
  expect(protectedSource({ ...first, x: 54 }, image)).toBe(canvas)
  expect(filters).toHaveLength(0)
  expect(protectedSource({ ...first, adjustments: { sharpness: 25, blur: 4 } }, image)).toBe(canvas)
  expect(filters.at(-1)).toBe('blur(4px)')
  expect(protectedSource({ ...first, adjustments: { sharpness: 50, blur: 4 } }, image)).toBe(canvas)
  expect(filters).toContain('url(#ps-sharpness-50)')
  expect(protectedSource({ ...first, adjustments: {} }, image)).toBe(image)
  expect(canvas.width).toBe(0)
})

it('evicts least recently used surfaces at the entry budget', () => {
  const source = (id: number) => protectedSource({ ...layer, id: String(id), adjustments }, image)
  const first = source(0)
  const second = source(1)
  for (let i = 2; i < 12; i++) source(i)
  source(0)
  source(12)
  expect(first.width).toBe(24)
  expect(second.width).toBe(0)
})
