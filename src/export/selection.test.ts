import { expect, it } from 'vitest'
import { defaultAnnotation, makeAnnotation } from '../annotation'
import type { Layer, Project } from '../model'
import { DEFAULT_TEXT } from '../text'
import { renderImage } from './image'
import { exportSelection } from './selection'

function layer(id: string, patch: Partial<Layer> = {}): Layer {
  return {
    id,
    name: id,
    width: 20,
    height: 10,
    x: 50,
    y: 40,
    rotation: 0,
    opacity: 1,
    visible: true,
    ...patch,
  }
}

const project = (...layers: Layer[]): Project => ({ version: 1, width: 100, height: 80, layers })

it('intersects each selected frame with the board before computing a rounded union', () => {
  const a = layer('a', { x: 0.25, y: 69.5, locked: true })
  const b = layer('b', { x: 55.5, y: 76, opacity: 0.2 })
  const board = project(
    a,
    layer('outside', { x: 110, y: 10 }),
    layer('hidden', { visible: false }),
    layer('transparent', { opacity: 0 }),
    layer('other'),
    b,
  )
  const snapshot = structuredClone(board)
  expect(exportSelection(board, ['b', 'hidden', 'a', 'outside', 'transparent', 'a'])).toEqual({
    layers: [a, b],
    region: { x: 0, y: 64, width: 66, height: 16 },
  })
  expect(board).toEqual(snapshot)
})

it('never falls back to the full board when the selection cannot be exported', async () => {
  const board = project(layer('outside', { x: -10 }), layer('other'))
  for (const selectedIds of [[], ['outside'], ['unknown']]) {
    expect(exportSelection(board, selectedIds)).toBeNull()
    await expect(renderImage(board, { width: 1, height: 1, selectedIds })).rejects.toThrow(
      /选中对象/,
    )
  }
})

it('keeps the exact selected members when editing text inside a group', () => {
  const text = layer('text', { groupId: 'g', text: DEFAULT_TEXT })
  const sibling = layer('photo', { groupId: 'g', x: 80 })
  const board = project(sibling, text)
  expect(exportSelection(board, ['text'])?.layers).toEqual([text])
  expect(exportSelection(board, ['text', 'photo'])?.layers).toEqual([sibling, text])
})

it('uses painted lines and arrows instead of their larger interaction handles', () => {
  const start = { x: 0, y: -2 }
  const end = { x: 16, y: -2 }
  const style = { ...defaultAnnotation, strokeWidth: 2 }
  const line = makeAnnotation({ ...style, kind: 'line' }, start, end, false)!
  const arrow = makeAnnotation(style, start, end, false)!
  expect(exportSelection(project(line), [line.id])).toBeNull()
  expect(exportSelection(project({ ...line, y: 8 }), [line.id])?.region).toEqual({
    x: 0,
    y: 7,
    width: 16,
    height: 2,
  })
  expect(exportSelection(project({ ...arrow, y: 8, rotation: 90 }), [arrow.id])?.region).toEqual({
    x: 3,
    y: 0,
    width: 10,
    height: 16,
  })
})

it('includes rotated padding and shadow, even for a shadow-only intersection', () => {
  const image = layer('photo', {
    x: -8,
    rotation: 90,
    decoration: { padding: 2, shadow: true, shadowX: 3, shadowY: -8, shadowBlur: 1 },
  })
  // Padded frame spans [-15, -1] × [28, 52]. Offset (+8,+3), blur extends by 3.
  expect(exportSelection(project(image), [image.id])?.region).toEqual({
    x: 0,
    y: 28,
    width: 10,
    height: 30,
  })
})

it('keeps text shadow in board axes and a round marker independent of rotation', () => {
  const text = layer('caption', {
    rotation: -90,
    text: { ...DEFAULT_TEXT, shadow: '#ffffff', shadowX: 10, shadowY: -8, shadowBlur: 4 },
  })
  const marker = layer('badge', { height: 20, rotation: 45, marker: { number: 1, color: '#fff' } })
  const board = project(text, marker)
  expect(exportSelection(board, [text.id])?.region).toEqual({ x: 45, y: 16, width: 26, height: 34 })
  expect(exportSelection(board, [marker.id])?.region).toEqual({
    x: 40,
    y: 30,
    width: 20,
    height: 20,
  })
})
