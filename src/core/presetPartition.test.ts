import { expect, it } from 'vitest'
import { columns, partitionSlots, rows } from './presetPartition'

it('reserves a second subtree minimum after the first changes the remaining ratio', () => {
  const root = columns(columns(1, 1, 1), columns(1, 1, 1, 1), 2)
  const slots = partitionSlots(root, 22, 1, 1)
  expect(slots?.map(({ frame }) => frame.right - frame.left)).toEqual([1, 1, 1, 1, 1, 1, 1, 8])
})

it('awards pixels by largest remainder and breaks ties in declaration order', () => {
  const slots = partitionSlots(rows(1, 3, 4, 2), 1, 20, 2)
  expect(slots?.map(({ frame }) => frame.bottom - frame.top)).toEqual([1, 4, 6, 3])
  const tied = partitionSlots(columns(3, 1, 4), 16, 1, 2)
  expect(tied?.map(({ frame }) => frame.right - frame.left)).toEqual([5, 1, 6])
})

it('preserves branch weights and depth-first ids through a single-child split', () => {
  const root = columns({ ...rows(1, 2), weight: 2 }, rows(3))
  expect(partitionSlots(root, 16, 9, 1)).toEqual([
    { id: 'w1', frame: { left: 0, top: 0, right: 10, bottom: 3 } },
    { id: 'w2', frame: { left: 0, top: 4, right: 10, bottom: 9 } },
    { id: 'w3', frame: { left: 11, top: 0, right: 16, bottom: 9 } },
  ])
})

it('fits exactly at the nested minimum and rejects either axis one pixel short', () => {
  const root = rows(columns(1, 1), columns(1, 1, 1))
  expect(partitionSlots(root, 7, 4, 2)).toHaveLength(5)
  expect(partitionSlots(root, 6, 4, 2)).toBeNull()
  expect(partitionSlots(root, 7, 3, 2)).toBeNull()
})

it('rejects overflowing weights before they produce invalid coordinates', () => {
  const tooLarge = columns(Number.MAX_VALUE, 1)
  expect(() => partitionSlots(tooLarge, 100, 100, 0)).toThrow(/权重/)
  expect(() => partitionSlots(rows(tooLarge, 1), 100, 100, 0)).toThrow(/权重/)
})
