import { expect, it } from 'vitest'
import type { Project } from '../model'
import { exportError, exportGeometry } from './geometry'
import { renderImage } from './image'

const board: Project = { version: 1, width: 320, height: 240, layers: [] }
const region = { x: 17, y: 30, width: 100, height: 50 }

it('keeps exact board dimensions and allows the last pixel and the output budget boundary', () => {
  expect(exportGeometry(board, board)).toEqual({
    source: { x: 0, y: 0, width: 320, height: 240 },
    scaleX: 1,
    scaleY: 1,
    left: 0,
    top: 0,
  })
  expect(
    exportError(board, {
      region: { x: 319, y: 239, width: 1, height: 1 },
      width: 8192,
      height: 4096,
    }),
  ).toBeNull()
})

it.each([
  ['stretch', 2, 4, 0, 0],
  ['contain', 2, 2, 0, 50],
  ['cover', 4, 4, -100, 0],
] as const)('centres the %s mapping', (fit, scaleX, scaleY, left, top) => {
  const options = { region, width: 200, height: 200, fit }
  expect(exportGeometry(board, options)).toEqual({ source: region, scaleX, scaleY, left, top })
})

it('aligns padded content to integer pixels but keeps fractional centred crop offsets', () => {
  const options = { region, width: 201, height: 201 }
  expect(exportGeometry(board, { ...options, fit: 'contain' })).toMatchObject({
    scaleX: 2.01,
    scaleY: 2.02,
    top: 50,
    left: 0,
  })
  expect(exportGeometry(board, { ...options, fit: 'cover' }).left).toBeCloseTo(-100.5)
  expect(exportGeometry(board, { ...options, fit: 'contain', width: 1 }).scaleY).toBe(1 / 50)
})

it('rejects invalid region or output before accessing the DOM or allocating a surface', async () => {
  const size = { width: 160, height: 120 }
  for (const invalid of [
    { x: -1 },
    { y: -1 },
    { x: NaN },
    { y: Infinity },
    { x: 0.5 },
    { y: 1.1 },
    { width: 0 },
    { height: -1 },
    { height: 3.5 },
    { width: NaN },
    { x: 221 },
    { y: 191 },
  ]) {
    const options = { ...size, region: { ...region, ...invalid } }
    await expect(renderImage(board, options)).rejects.toThrow(/区域/)
  }
  for (const invalid of [
    { width: 0 },
    { height: 0.5 },
    { width: Infinity },
    { width: 8193 },
    { width: 8192, height: 4097 },
  ]) {
    await expect(renderImage(board, { ...size, ...invalid, region })).rejects.toThrow(/宽高|像素/)
  }
})

it.each(['jpeg', 'webp'] as const)(
  'checks %s quality before allocating a canvas',
  async (format) => {
    for (const quality of [0, -1, 101, NaN, Infinity, 15.5]) {
      await expect(renderImage(board, { ...board, format, quality })).rejects.toThrow(/压缩质量/)
    }
    for (const quality of [undefined, 1, 100]) {
      expect(exportError(board, { ...board, format, quality })).toBeNull()
    }
    expect(exportError(board, { ...board, format: 'png', quality: NaN })).toBeNull()
  },
)
