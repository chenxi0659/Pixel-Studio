import { expect, it } from 'vitest'
import { matchTiles, type RGB } from './match'

const red: RGB = [255, 0, 0]
const blue: RGB = [0, 0, 255]
const green: RGB = [0, 255, 0]

it('matches nearest colors at full strength and skips transparent cells', () => {
  const target: (RGB | null)[] = [[235.5, 10, 0], red, null, green, [18, 12, 240], blue]
  const run = () => matchTiles([blue, green, red], target, 3, 100, 0)
  expect(run()).toEqual(Int32Array.of(2, 2, -1, 1, 0, 0))
  expect(run()).toEqual(run())
  expect(matchTiles([red], [null, null], 2, 80, 1)).toEqual(Int32Array.of(-1, -1))
})

it('trades usage balance for color fidelity continuously', () => {
  const target = Array<RGB>(100).fill(red)
  const hits = (strength: number) =>
    matchTiles([red, blue], target, 10, strength, 0).filter((v) => v === 0).length
  expect(hits(0)).toBe(50)
  expect(hits(50)).toBeGreaterThan(50)
  expect(hits(50)).toBeLessThan(100)
  expect(hits(100)).toBe(100)
})

it('balances identical photos without side neighbours on flat fields', () => {
  for (const count of [2, 3, 4, 7]) {
    for (const columns of [1, 4, 7, 12]) {
      for (const strength of [0, 60, 100]) {
        const sources = Array<RGB>(count).fill(red)
        const grid = matchTiles(sources, Array<RGB>(12 * columns).fill(green), columns, strength, 0)
        const counts = sources.map((_, k) => grid.filter((v) => v === k).length)
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
        expect(
          grid.some((v, i) => v === grid[i - columns] || (i % columns !== 0 && v === grid[i - 1])),
        ).toBe(false)
      }
    }
  }
})

it('treats the reuse limit as a hard cap even for exact matches', () => {
  const colors = [red, blue]
  expect(matchTiles(colors, [red, null, red, red, red], 5, 100, 2)).toEqual(
    Int32Array.of(0, -1, 0, 1, 1),
  )
  expect(() => matchTiles(colors, [red, red, null, red], 2, 100, 1)).toThrow('照片数量不足')
})

it('rejects invalid input before assigning slots', () => {
  for (const n of [0, 501])
    expect(() => matchTiles(Array<RGB>(n).fill(red), [red], 1, 0, 1)).toThrow('照片')
  expect(() => matchTiles([red], Array<RGB>(16385).fill(red), 1, 0, 0)).toThrow('格')
  for (const n of [0, 1.5, 16385]) expect(() => matchTiles([red], [red], n, 0, 0)).toThrow('列数')
  for (const n of [-1, 101, NaN]) expect(() => matchTiles([red], [red], 1, n, 1)).toThrow('强度')
  for (const n of [-1, 1.5, 16385]) expect(() => matchTiles([red], [red], 1, 0, n)).toThrow('上限')
  for (const n of [-1, 256, NaN]) {
    expect(() => matchTiles([[0, n, 0]], [red], 1, 0, 0)).toThrow('通道')
    expect(() => matchTiles([red], [[0, n, 0]], 1, 0, 0)).toThrow('通道')
  }
})

it('assigns the maximum grid with 500 photos and a tight limit', () => {
  const colors = Array.from({ length: 500 }, (_, i): RGB => [i % 256, i % 97, i % 173])
  const target = Array.from({ length: 16384 }, (_, i): RGB => [i % 167, i % 211, i % 251])
  const grid = matchTiles(colors, target, 128, 92, 33)
  const uses = new Uint16Array(colors.length)
  for (const k of grid) uses[k]++
  expect(Math.max(...uses)).toBeLessThanOrEqual(33)
  expect(uses.reduce((sum, n) => sum + n, 0)).toBe(16384)
})
