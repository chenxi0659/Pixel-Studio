import { afterEach, expect, it, vi } from 'vitest'
import { presetGeometry } from '../core/preset'
import type { Layer, PresetMask, PresetWindow, Project, Redaction } from '../model'
import { renderImage } from './image'
import { exportSelection, hiddenCoverError } from './selection'

const cover: Redaction = {
  id: 'cover',
  kind: 'rect',
  rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
  effect: 'solid',
  color: '#112233',
  strength: 16,
  brushSize: 40,
  layerState: { locked: true },
}
const hidden: Redaction = { ...cover, layerState: { hidden: true, locked: true } }

function photo(id: string, patch: Partial<Layer> = {}): PresetWindow['image'] {
  return {
    id,
    name: id,
    assetId: 'a'.repeat(64),
    x: 10,
    y: 20,
    width: 20,
    height: 20,
    rotation: 0,
    visible: true,
    locked: true,
    opacity: 0.5,
    redactions: [cover],
    ...patch,
  }
}

function pane(id: string, left: number, patch: Partial<Layer> = {}): PresetWindow {
  return {
    id: `window-${id}`,
    frame: { left, top: 10, right: left + 20, bottom: 30 },
    image: photo(id, { x: left + 10, ...patch }),
  }
}

function parent(patch: Partial<PresetMask> = {}): Layer {
  const preset: PresetMask = {
    x: 0,
    y: 0,
    scale: 1,
    windows: [pane('a', 10), pane('b', 40)],
    background: { kind: 'transparent' },
    backgroundFrame: { left: 4, top: 4, right: 45, bottom: 60 },
    ...patch,
  }
  return {
    id: 'preset',
    name: '拼图',
    visible: true,
    locked: true,
    opacity: 0.6,
    preset,
    ...presetGeometry(preset),
  }
}

const board = (...layers: Layer[]): Project => ({ version: 3, width: 100, height: 80, layers })
const select = (layer: Layer) => exportSelection(board(layer), [layer.id])
const transform = { x: -10.5, y: 5.25, scale: 1.5 }
const solid = { kind: 'solid', color: '#123456' } as const

it('clips transformed windows to the board and ignores overflow from decorated pictures', () => {
  const a = pane('a', 10, { width: 130, rotation: 30, decoration: { padding: 12, shadow: true } })
  const layer = parent({ ...transform, windows: [a, pane('b', 60)] })
  expect(select(layer)).toEqual({ layers: [layer], region: { x: 4, y: 20, width: 96, height: 31 } })
})

it.each([solid, { kind: 'image', image: photo('bg') }] as const)(
  'includes the fixed $kind background beyond the control box and keeps moved windows',
  (background) => {
    const layer = parent({ ...transform, background })
    const before = structuredClone(layer)
    expect(select(layer)?.region).toEqual({ x: 0, y: 11, width: 80, height: 69 })
    expect(layer).toEqual(before)
    expect(layer).toMatchObject({ x: 42, y: 35.25, width: 75, height: 30 })
    const outside = [pane('a', 100), pane('b', 130)]
    expect(select(parent({ background, windows: outside }))?.region).toEqual({
      x: 4,
      y: 4,
      width: 41,
      height: 56,
    })
  },
)

it('rejects a board spanned only by gaps and excludes distant frames before taking the union', () => {
  const outside = pane('a', -20)
  expect(select(parent({ windows: [outside, pane('b', 100)] }))).toBeNull()
  const distant = {
    background: solid,
    backgroundFrame: { left: 150, top: 4, right: 200, bottom: 60 },
  }
  expect(select(parent({ ...distant, windows: [outside, pane('b', -60)] }))).toBeNull()
  const layer = parent({ ...distant, windows: [outside, pane('b', 40)] })
  expect(select(layer)?.region).toEqual({ x: 40, y: 10, width: 20, height: 20 })
})

it.each([{ visible: false }, { opacity: 0 }])(
  'skips %j at either level for bounds and covers',
  (state) => {
    const inactive = { ...state, redactions: [hidden] }
    const background = { kind: 'image', image: photo('bg', inactive) } as const
    const a = pane('a', 10, inactive)
    const layer = parent({ background, windows: [a, pane('b', 40)] })
    expect(select(layer)?.region).toEqual({ x: 40, y: 10, width: 20, height: 20 })
    expect(select(parent({ background, windows: [a, pane('b', 40, inactive)] }))).toBeNull()
    const masked = parent({
      background: { kind: 'image', image: photo('bg', { redactions: [hidden] }) },
    })
    const inactiveParent = { ...masked, ...state }
    expect(select(inactiveParent)).toBeNull()
    expect(hiddenCoverError([layer, inactiveParent, photo('other', inactive)])).toBeUndefined()
  },
)

it('keeps only selected on-board parents and plain layers in stack order', async () => {
  const layer = parent({ background: { kind: 'image', image: photo('bg') } })
  const ordinary = photo('ordinary')
  const blocked = photo('blocked', { redactions: [hidden] })
  const outside = parent({
    x: 100,
    windows: [pane('c', 10, { redactions: [hidden] }), pane('d', 40)],
  })
  const project = board(ordinary, blocked, layer, { ...outside, id: 'outside' })
  const selection = exportSelection(project, ['preset', 'ordinary', 'outside', 'preset'])!
  expect(selection.layers).toEqual([ordinary, layer])
  expect(selection.region).toEqual({ x: 0, y: 4, width: 60, height: 56 })
  expect(hiddenCoverError(selection.layers)).toBeUndefined()
  expect(hiddenCoverError([blocked])).toMatch(/隐藏的打码层/)
  expect(hiddenCoverError([outside])).toMatch(/隐藏的打码层/)
  for (const id of ['a', 'bg', 'window-a']) {
    expect(exportSelection(project, [id])).toBeNull()
    await expect(renderImage(project, { width: 1, height: 1, selectedIds: [id] })).rejects.toThrow(
      /选中对象/,
    )
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each(['window', 'background'])(
  'blocks a hidden %s cover before canvas allocation even with the same asset and local cover ID',
  async (owner) => {
    const createElement = vi.fn()
    vi.stubGlobal('document', { createElement })
    const risk = { redactions: [hidden] }
    const layer = parent({
      background: { kind: 'image', image: photo('bg', owner === 'background' ? risk : {}) },
      windows: [pane('a', 10), pane('b', 40, owner === 'window' ? risk : {})],
    })
    const project = board(layer)
    const output = { width: 200, height: 160 }
    const region = { x: 90, y: 70, width: 10, height: 10 }
    const error = /隐藏的打码层/
    expect(hiddenCoverError([layer])).toMatch(error)
    await expect(renderImage(project)).rejects.toThrow(error)
    await expect(renderImage(project, { ...output, format: 'jpeg', region })).rejects.toThrow(error)
    await expect(
      renderImage(project, { ...output, format: 'webp', selectedIds: [layer.id] }),
    ).rejects.toThrow(error)
    expect(createElement).not.toHaveBeenCalled()
  },
)
