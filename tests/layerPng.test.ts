import { beforeEach, expect, it, vi } from 'vitest'
import { renderImage } from '../src/export/image'
import { layerPngs } from '../src/export/layerPng'
import type { Layer, PresetMask, Project, Redaction } from '../src/model'

vi.mock('../src/export/image', () => ({ renderImage: vi.fn() }))
beforeEach(() => {
  vi.mocked(renderImage).mockReset().mockResolvedValue(new Blob())
})

const image = (id: string, patch: Partial<Layer> = {}) => ({
  name: '照片',
  x: 10,
  y: 20,
  width: 30,
  height: 20,
  rotation: 0,
  opacity: 1,
  visible: true,
  locked: true,
  ...patch,
  id,
  assetId: 'a'.repeat(64),
})
const board = (...layers: Layer[]): Project => ({ version: 3, width: 100, height: 80, layers })
const hidden: Redaction = {
  id: 'cover',
  kind: 'rect',
  rect: { x: 0, y: 0, width: 1, height: 1 },
  color: '#000000',
  strength: 4,
  effect: 'solid',
  brushSize: 40,
  layerState: { hidden: true },
}
const a = image('a')
const b = image('b', { x: 90, y: 70 })
const project = board(
  a,
  image('other'),
  image('outside', { x: -50 }),
  image('off', { visible: false }),
  b,
)
const ids = ['b', 'a', 'b', 'outside', 'off']

it('merges the visible stack in document order at board resolution', async () => {
  const jobs = layerPngs(project, ids, 'merged')
  expect(jobs).toHaveLength(1)
  expect(renderImage).not.toHaveBeenCalled()
  await jobs[0].render()
  expect(renderImage).toHaveBeenCalledWith(board(a, b), {
    width: 100,
    height: 70,
    region: { x: 0, y: 10, width: 100, height: 70 },
  })
})

it('renders one lazy file per visible member with independent bounds and original names', async () => {
  const jobs = layerPngs(project, ids, 'separate')
  expect(jobs.map((job) => job.name)).toEqual(['照片', '照片'])
  await jobs[1].render()
  expect(renderImage).toHaveBeenCalledTimes(1)
  expect(renderImage).toHaveBeenCalledWith(board(b), {
    width: 25,
    height: 20,
    region: { x: 75, y: 60, width: 25, height: 20 },
  })
})

it('rejects the entire batch before rendering if any selected image has hidden covers', () => {
  const unsafe = board(a, image('b', { redactions: [hidden] }))
  expect(() => layerPngs(unsafe, ids, 'separate')).toThrow(/隐藏的打码层/)
  expect(() => layerPngs(unsafe, ['a', 'redaction:b:cover'], 'merged')).toThrow(/单独导出打码层/)
  expect(() => layerPngs(project, ['outside', 'off'], 'separate')).toThrow(/选中对象/)
  expect(renderImage).not.toHaveBeenCalled()
})

const preset: PresetMask = {
  x: -5,
  y: 2,
  scale: 2,
  background: { kind: 'solid', color: '#ffffff' },
  backgroundFrame: { left: 0, top: 0, right: 50, bottom: 40 },
  windows: [
    { id: 'first', frame: { left: 5, top: 15, right: 15, bottom: 25 }, image: a },
    {
      id: 'second',
      frame: { left: 25, top: 15, right: 35, bottom: 25 },
      image: image('c', { x: 30 }),
    },
  ],
}
const parent: Layer = {
  id: 'parent',
  name: '拼图',
  x: 35,
  y: 42,
  width: 60,
  height: 20,
  rotation: 0,
  opacity: 0.6,
  visible: true,
  preset,
}
it('keeps the complete preset for a parent but isolates the transformed clip for a child', async () => {
  const source = board(parent)
  const snapshot = structuredClone(source)
  const [whole] = layerPngs(source, ['parent'], 'separate')
  const [child] = layerPngs(source, ['parent'], 'merged', 'first')
  expect([whole.name, child.name]).toEqual(['拼图', '照片'])
  await whole.render()
  expect(renderImage).toHaveBeenLastCalledWith(source, {
    width: 95,
    height: 78,
    region: { x: 0, y: 2, width: 95, height: 78 },
  })
  await child.render()
  expect(renderImage).toHaveBeenLastCalledWith(
    board({
      ...parent,
      name: '照片',
      preset: { ...preset, windows: [preset.windows[0]], background: { kind: 'transparent' } },
    }),
    { width: 20, height: 20, region: { x: 5, y: 32, width: 20, height: 20 } },
  )
  expect(source).toEqual(snapshot)
})

it('never falls back from a stale, hidden or unsafe window to the parent or raw source', () => {
  const unsafe = board({
    ...parent,
    preset: {
      ...preset,
      windows: [
        { ...preset.windows[0], image: image('a', { redactions: [hidden] }) },
        preset.windows[1],
      ],
    },
  })
  expect(() => layerPngs(unsafe, ['parent'], 'merged', 'first')).toThrow(/隐藏的打码层/)
  expect(() => layerPngs(unsafe, ['parent'], 'separate')).toThrow(/隐藏的打码层/)
  expect(() => layerPngs(unsafe, ['parent'], 'merged', 'second')).not.toThrow()
  expect(() => layerPngs(unsafe, ['parent'], 'merged', 'gone')).toThrow(/子图片/)
  expect(() =>
    layerPngs(board({ ...parent, visible: false }), ['parent'], 'merged', 'first'),
  ).toThrow(/选中对象/)
})
