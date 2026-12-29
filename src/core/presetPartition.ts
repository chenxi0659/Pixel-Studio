import type { PresetSlot } from '../model'

type Axis = 'x' | 'y'
export type Partition = number | { axis: Axis; weight: number; children: readonly Partition[] }

export function columns(...children: Partition[]): Exclude<Partition, number> {
  return { axis: 'x', weight: 1, children }
}

export function rows(...children: Partition[]): Exclude<Partition, number> {
  return { axis: 'y', weight: 1, children }
}

interface Measured {
  weight: number
  x: number
  y: number
  split?: { axis: Axis; children: Measured[] }
}

function measure(part: Partition, gap: number): Measured {
  const weight = typeof part === 'number' ? part : part.weight
  if (!Number.isFinite(weight) || weight <= 0) throw Error('分区权重须为正数')
  if (typeof part === 'number') return { weight, x: 1, y: 1 }
  const { axis } = part
  const children = part.children.map((child) => measure(child, gap))
  if (!children.length) throw Error('分区不能为空')
  const minimum = (a: Axis) =>
    a === axis
      ? children.reduce((sum, child) => sum + child[a], (children.length - 1) * gap)
      : Math.max(...children.map((child) => child[a]))
  return { weight, x: minimum('x'), y: minimum('y'), split: { axis, children } }
}

function allocate(children: Measured[], axis: Axis, pixels: number) {
  const shares = children.map((child, i) => ({
    i,
    min: child[axis],
    weight: child.weight,
    rest: -1,
  }))
  let total = children.reduce((sum, child) => sum + child.weight, 0)
  // This bounds every cross-product used to compare and allocate the shares.
  if (!Number.isFinite(pixels * total)) throw Error('分区权重过大')
  let extra = pixels
  const sizes: number[] = []

  // Highest minimum per unit of weight first. Once a share fits, all remaining shares fit.
  shares.sort((a, b) => b.min * a.weight - a.min * b.weight)
  for (const share of shares) {
    const { i, min, weight } = share
    const numerator = pixels * weight
    if (numerator < min * total) {
      sizes[i] = min
      pixels -= min
      total -= weight
    } else {
      sizes[i] = Math.floor(numerator / total)
      share.rest = numerator - sizes[i] * total
    }
    extra -= sizes[i]
  }
  shares.sort((a, b) => b.rest - a.rest || a.i - b.i)
  for (let i = 0; i < extra; i++) sizes[shares[i].i]++
  return sizes
}

export function partitionSlots(
  root: Partition,
  width: number,
  height: number,
  gap: number,
): PresetSlot[] | null {
  const tree = measure(root, gap)
  if (tree.x > width || tree.y > height) return null
  const slots: PresetSlot[] = []

  function place(node: Measured, left: number, top: number, w: number, h: number) {
    if (!node.split) {
      slots.push({
        id: `w${slots.length + 1}`,
        frame: { left, top, right: left + w, bottom: top + h },
      })
      return
    }
    const { axis, children } = node.split
    const horizontal = axis === 'x'
    const sizes = allocate(children, axis, (horizontal ? w : h) - (children.length - 1) * gap)
    let cursor = horizontal ? left : top
    children.forEach((child, i) => {
      if (horizontal) place(child, cursor, top, sizes[i], h)
      else place(child, left, cursor, w, sizes[i])
      cursor += sizes[i] + gap
    })
  }

  place(tree, 0, 0, width, height)
  return slots
}
