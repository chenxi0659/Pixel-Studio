import { expect, it } from 'vitest'
import type { Layer, Redaction } from '../src/model'
import { layerTree, type LayerTreeRow } from '../src/ui/layerTree'

const none: ReadonlySet<string> = new Set()

function image(id: string, groupId?: string): Layer {
  return {
    id,
    groupId,
    assetId: 'a'.repeat(64),
    name: id,
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}

function cover(layerState?: Redaction['layerState']): Redaction {
  return {
    id: 'r',
    kind: 'rect',
    rect: { x: 0, y: 0, width: 1, height: 1 },
    effect: 'solid',
    color: '#112233',
    strength: 16,
    brushSize: 40,
    layerState,
  }
}

function order(rows: LayerTreeRow[]) {
  return rows.map((row) =>
    row.kind === 'group'
      ? [row.group.id, row.segment, row.top.id, row.bottom.id]
      : [row.layer.id, row.index],
  )
}

it('keeps standalone layers in display order with their original references and indices', () => {
  expect(layerTree([], none, none)).toEqual([])
  const layers = Object.freeze([Object.freeze(image('bottom')), Object.freeze(image('top'))])
  const rows = layerTree(layers, none, none)
  expect(order(rows)).toEqual([
    ['top', 1],
    ['bottom', 0],
  ])
  for (const row of rows) {
    expect(row.kind).toBe('layer')
    if (row.kind === 'layer') expect(row.layer).toBe(layers[row.index])
  }
})

it('splits interleaved groups at real stack boundaries and folds all runs of just one group', () => {
  const layers = [
    image('a', 'G'),
    image('b', 'H'),
    image('c', 'G'),
    image('d', 'G'),
    image('x'),
    image('e', 'H'),
    image('f', 'G'),
    image('g', 'G'),
  ]
  const expanded = layerTree(layers, none, none)
  expect(order(expanded)).toEqual([
    ['G', 1, 'g', 'f'],
    ['g', 7],
    ['f', 6],
    ['H', 1, 'e', 'e'],
    ['e', 5],
    ['x', 4],
    ['G', 2, 'd', 'c'],
    ['d', 3],
    ['c', 2],
    ['H', 2, 'b', 'b'],
    ['b', 1],
    ['G', 3, 'a', 'a'],
    ['a', 0],
  ])
  const folded = layerTree(layers, new Set(['group:G']), none)
  expect(order(folded)).toEqual([
    ['G', 1, 'g', 'f'],
    ['H', 1, 'e', 'e'],
    ['e', 5],
    ['x', 4],
    ['G', 2, 'd', 'c'],
    ['H', 2, 'b', 'b'],
    ['b', 1],
    ['G', 3, 'a', 'a'],
  ])
  const headers = folded.filter((row) => row.kind === 'group')
  expect(headers[0].top).toBe(layers[7])
  expect(headers[0].bottom).toBe(layers[6])
  expect(headers[0].group).toMatchObject({ number: 1, count: 5, segments: 3 })
  expect(headers[1].group).toMatchObject({ number: 2, count: 2, segments: 2 })
  expect(headers[2].group).toBe(headers[0].group)
  expect(headers[3].group).toBe(headers[1].group)
  expect(headers[4].group).toBe(headers[0].group)
  expect(layerTree(layers, none, none)).toEqual(expanded)
})

it('summarizes mixed legacy flags and hidden covers across a standalone separator when folded', () => {
  const layers = [
    { ...image('bottom', 'g'), visible: false, redactions: [cover({ hidden: true })] },
    { ...image('lower', 'g'), locked: true },
    image('middle'),
    { ...image('upper', 'g'), locked: true, visible: false },
    { ...image('top', 'g'), redactions: [cover({ locked: true })] },
  ]
  const before = structuredClone(layers)
  const picked = new Set(['lower', 'middle', 'top'])
  const collapsed = new Set(['source:top', 'group:g'])
  const rows = layerTree(layers, collapsed, picked)
  expect(order(rows)).toEqual([
    ['g', 1, 'top', 'upper'],
    ['middle', 2],
    ['g', 2, 'lower', 'bottom'],
  ])
  for (const row of rows) {
    if (row.kind !== 'group') continue
    expect(row.group).toEqual({
      id: 'g',
      number: 1,
      segments: 2,
      count: 4,
      locked: 2,
      hidden: 2,
      risk: true,
      selected: 2,
      containsActiveChild: false,
    })
  }
  expect(layers).toEqual(before)
  expect([...picked]).toEqual(['lower', 'middle', 'top'])
  expect([...collapsed]).toEqual(['source:top', 'group:g'])
})

it('keeps singleton groups, special IDs and namesake image branches distinct', () => {
  const layers = [
    image('constructor', '__proto__'),
    image('__proto__'),
    image('toString', 'constructor'),
  ]
  const rows = layerTree(
    layers,
    new Set(['source:constructor', 'source:toString', 'group:__proto__']),
    new Set(['__proto__']),
  )
  expect(order(rows)).toEqual([
    ['constructor', 1, 'toString', 'toString'],
    ['toString', 2],
    ['__proto__', 1],
    ['__proto__', 1, 'constructor', 'constructor'],
  ])
  const headers = rows.filter((row) => row.kind === 'group')
  expect(headers.map(({ group }) => [group.number, group.count, group.selected])).toEqual([
    [1, 1, 0],
    [2, 1, 0],
  ])
})

it('tracks the active child by owner separately from explicit member selection', () => {
  const layers = [
    { ...image('a', 'first'), redactions: [cover()] },
    { ...image('b', 'second'), redactions: [cover(), { ...cover({ locked: true }), id: 'pin' }] },
    image('c', 'first'),
  ]
  const folded = new Set(['group:first', 'group:second'])
  const child = layerTree(layers, folded, new Set(['redaction:a:r']), 'a')
  const privacy = layerTree(layers, folded, new Set(['b']), 'b')
  const status = (rows: LayerTreeRow[]) =>
    rows.map((row) => {
      if (row.kind === 'layer') throw Error('折叠组合仍显示成员')
      const { id, selected, containsActiveChild, risk, locked } = row.group
      return [id, selected, containsActiveChild, risk, locked]
    })
  expect(status(child)).toEqual([
    ['first', 0, true, false, 0],
    ['second', 0, false, false, 0],
    ['first', 0, true, false, 0],
  ])
  expect(status(privacy)).toEqual([
    ['first', 0, false, false, 0],
    ['second', 1, true, false, 0],
    ['first', 0, false, false, 0],
  ])
})

it('handles 10,000 layers alternating between 5,000 groups without losing run boundaries', () => {
  const layers = Array.from({ length: 10_000 }, (_, i) => image(`l${i}`, `g${i % 5000}`))
  const collapsed = new Set(Array.from({ length: 5000 }, (_, i) => `group:g${i}`))
  const rows = layerTree(layers, collapsed, new Set(['l0']))
  expect(rows).toHaveLength(10_000)
  expect(
    rows.every(
      (row, i) =>
        row.kind === 'group' &&
        row.top === layers[9999 - i] &&
        row.bottom === row.top &&
        row.segment === (i < 5000 ? 1 : 2) &&
        row.group.number === (i % 5000) + 1 &&
        row.group.segments === 2 &&
        row.group.count === 2 &&
        row.group.selected === (row.group.id === 'g0' ? 1 : 0),
    ),
  ).toBe(true)
})
