import { beforeEach, expect, it, vi, afterEach } from 'vitest'
import { useEditor } from '../src/core/store'
import { createSampler, samplePosition } from '../src/sampler'
import { makeMarker, defaultMarker } from '../src/marker'
import { defaultAnnotation, makeAnnotation } from '../src/annotation'
import { makeInk } from '../src/ink'
const state = useEditor.getState
const sample = { x: 22, y: 50, hex: '#ABC123', alpha: 102 }
beforeEach(() => state().reset())
afterEach(() => vi.unstubAllGlobals())

it('uses half-open project bounds and floors to the actual pixel', () => {
  const p = state().project
  expect(samplePosition(p, { x: 1919.99, y: 1079.99 })).toEqual({ x: 1919, y: 1079 })
  for (const [x, y] of [
    [-0.001, 0],
    [0, -1],
    [1920, 0],
    [0, 1080],
    [NaN, 1],
    [1, Infinity],
  ])
    expect(samplePosition(p, { x, y })).toBeNull()
})

it('reuses a tile, invalidates the composite on project replacement and releases its surface', () => {
  const canvases: { width: number; height: number }[] = []
  const read = vi.fn((_x: number, _y: number, width: number, height: number) => ({
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(170),
  }))
  vi.stubGlobal('document', {
    createElement: () => {
      const c = {
        width: 0,
        height: 0,
        getContext: () => ({
          canvas: c,
          resetTransform: vi.fn(),
          translate: vi.fn(),
          clearRect: vi.fn(),
          getImageData: read,
          isContextLost: () => false,
        }),
      }
      canvases.push(c)
      return c
    },
  })
  const sampler = createSampler(),
    p = { ...state().project, width: 100000, height: 40000 }
  expect(sampler.read(p, { x: -1, y: 0 })).toBeNull()
  expect(canvases.length).toBe(0)
  expect(sampler.read(p, { x: 1919, y: 1079 })).toEqual({
    x: 1919,
    y: 1079,
    hex: '#AAAAAA',
    alpha: 170,
  })
  sampler.read(p, { x: 1918, y: 1078 })
  expect(read).toHaveBeenCalledTimes(1)
  sampler.read(p, sample)
  expect(read).toHaveBeenCalledTimes(2)
  expect(canvases).toEqual([{ width: 64, height: 64, getContext: expect.any(Function) }])
  sampler.read({ ...p }, sample)
  expect(canvases[0].width).toBe(0)
  sampler.dispose()
  expect(canvases[1].width).toBe(0)
})

it('sampling and tool defaults preserve history, selection and document pixels', () => {
  const e = state()
  e.setTool('picker')
  e.previewPixel(sample)
  e.pickPixel(sample)
  e.previewPixel(null)
  expect(state().picked).toEqual(sample)
  e.applyPicked('marker')
  expect(state()).toMatchObject({
    markerStyle: { color: '#abc123' },
    tool: 'marker',
    canUndo: false,
    dirty: false,
    picked: null,
  })
  e.setTool('picker')
  e.pickPixel(sample)
  e.applyPicked('annotation')
  expect(state()).toMatchObject({
    annotationStyle: { color: '#abc123' },
    tool: 'annotate',
    canUndo: false,
  })
})

it('rejects transparent and locked picks, and identical colors produce no extra history', () => {
  const e = state()
  const l = makeMarker(defaultMarker, 1, sample)
  e.add([l])
  e.setTool('picker')
  e.pickPixel({ ...sample, alpha: 0 })
  e.applyPicked('selected')
  expect(state().project.layers[0]).toEqual(l)
  e.pickPixel({ ...sample, hex: '#FF453A' })
  e.applyPicked('selected')
  e.undo()
  expect(state().project.layers).toHaveLength(0)
  e.add([{ ...l, locked: true }])
  e.setTool('picker')
  e.pickPixel(sample)
  e.applyPicked('selected')
  expect(state().project.layers[0].marker).toEqual(l.marker)
})

it('updates fill without changing stroke or opacity and supports undo and redo', () => {
  const e = state()
  const l = makeAnnotation({ ...defaultAnnotation, kind: 'rect' }, { x: 1, y: 1 }, sample, false)!
  e.add([{ ...l, opacity: 0.6 }])
  e.setTool('picker')
  e.pickPixel(sample)
  e.applyPicked('fill')
  expect(state().project.layers[0]).toMatchObject({
    annotation: { ...l.annotation, fill: '#abc123' },
    opacity: 0.6,
  })
  expect(state()).toMatchObject({ tool: 'select', selectedId: l.id, picked: null })
  e.undo()
  expect(state().project.layers[0].annotation?.fill).toBeNull()
  e.redo()
  expect(state().project.layers[0].annotation?.fill).toBe('#abc123')
})

it('applies RGB to highlighter ink without inheriting sample alpha or changing geometry', () => {
  const e = state()
  const l = makeInk({ ...defaultAnnotation, kind: 'highlighter' }, [sample])!
  e.add([l])
  e.setTool('picker')
  e.pickPixel({ ...sample, alpha: 1 })
  e.applyPicked('selected')
  expect(state().project.layers[0]).toEqual({
    ...l,
    annotation: { ...l.annotation, color: '#abc123' },
  })
  e.undo()
  expect(state().project.layers[0]).toEqual(l)
})

it('leaves text layout intact and clears previews on reset or exit', () => {
  const e = state()
  e.setTool('text')
  e.addText({ x: 300, y: 400 })
  const l = state().project.layers[0]
  e.setTool('picker')
  e.pickPixel(sample)
  e.applyPicked('selected')
  expect(state().project.layers[0]).toEqual({ ...l, text: { ...l.text, color: '#abc123' } })
  e.undo()
  expect(state().project.layers[0]).toEqual(l)
  e.setTool('picker')
  e.previewPixel(null, 'error')
  e.reset()
  e.pickPixel(sample)
  expect(state()).toMatchObject({
    picked: null,
    hoverPixel: null,
    pickerError: null,
    tool: 'select',
  })
})
