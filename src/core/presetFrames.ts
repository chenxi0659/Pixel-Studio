import type { PresetFrame, PresetHandle, PresetSlot, UV } from '../model'
import { MAX_COORDINATE } from './size'

const handles: readonly PresetHandle[] = ['move', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']

function coordinate(value: number) {
  return Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE
}

function overlaps(a: PresetFrame, b: PresetFrame) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

export function validateSlots(slots: readonly PresetSlot[]): void {
  if (!Array.isArray(slots) || slots.length < 2 || slots.length > 100)
    throw Error('预设蒙版需要 2–100 个窗口')
  const ids = new Set<string>()
  for (let i = 0; i < slots.length; i++) {
    const slot: PresetSlot = slots[i]
    if (typeof slot?.id !== 'string' || !slot.id.trim() || ids.has(slot.id))
      throw Error('窗口标识不能为空或重复')
    ids.add(slot.id)
    const f = slot.frame
    if (!f || ![f.left, f.top, f.right, f.bottom].every(coordinate))
      throw Error('窗口坐标无效或超出范围')
    if (f.right - f.left < 1 || f.bottom - f.top < 1) throw Error('窗口宽高不能小于 1 像素')
    for (let j = 0; j < i; j++) {
      if (overlaps(f, slots[j].frame)) throw Error('预设蒙版的窗口不能重叠')
    }
  }
}

export function frameBounds(slots: readonly PresetSlot[]): PresetFrame {
  let { left, top, right, bottom } = slots[0].frame
  for (const { frame } of slots) {
    left = Math.min(left, frame.left)
    top = Math.min(top, frame.top)
    right = Math.max(right, frame.right)
    bottom = Math.max(bottom, frame.bottom)
  }
  return { left, top, right, bottom }
}

// Adding one to a fractional edge can round towards it, leaving a span just below one.
function unitFrom(edge: number, sign: 1 | -1) {
  const other = edge + sign
  if ((other - edge) * sign >= 1) return other
  return other + sign * Number.EPSILON * Math.max(1, Math.abs(other))
}

function sweep(low: number, high: number, d: number, moveLow: boolean, moveHigh: boolean) {
  function at(time: number, contact?: number) {
    const shift = d * time
    let a = moveLow ? low + shift : low
    let b = moveHigh ? high + shift : high
    // Use the neighbour's exact edge: start + velocity * time can overshoot by an ulp.
    if (contact !== undefined) {
      if (d > 0) b = contact
      else a = contact
    }
    if (b - a < 1) {
      if (moveLow && (!moveHigh || d > 0)) a = Math.max(low, unitFrom(b, -1))
      else b = Math.min(high, unitFrom(a, 1))
    }
    return { a, b }
  }

  const end = at(1)
  if (!coordinate(end.a) || !coordinate(end.b)) throw Error('拖动后的窗口坐标超出范围')

  // Each edge moves monotonically. The endpoint tells us whether it crosses a boundary;
  // the original velocity gives the time, even if this axis later stops at the minimum size.
  function interval(min: number, max: number) {
    if ((high <= min && end.b <= min) || (low >= max && end.a >= max)) return
    const enter = high <= min ? (min - high) / d : low >= max ? (max - low) / d : -Infinity
    const leave = end.b <= min ? (min - high) / d : end.a >= max ? (max - low) / d : Infinity
    return { enter, leave, edge: d > 0 ? min : max }
  }
  return { at, interval }
}

/** Delta is always relative to pointer-down, in parent-local pixels. */
export function dragFrame(
  slots: readonly PresetSlot[],
  id: string,
  handle: PresetHandle,
  delta: UV,
): PresetFrame {
  const origin = slots.find((slot) => slot.id === id)?.frame
  if (!origin) throw Error('找不到要拖动的窗口')
  if (!handles.includes(handle) || !coordinate(delta?.x) || !coordinate(delta?.y))
    throw Error('窗口控制点或拖动距离无效')
  const moves = (side: string) => handle === 'move' || handle.includes(side)
  const x = sweep(origin.left, origin.right, delta.x, moves('w'), moves('e'))
  const y = sweep(origin.top, origin.bottom, delta.y, moves('n'), moves('s'))
  let time = 1
  let stopX: number | undefined
  let stopY: number | undefined
  for (const slot of slots) {
    if (slot.id === id) continue
    const { left, right, top, bottom } = slot.frame
    const tx = x.interval(left, right)
    const ty = y.interval(top, bottom)
    if (!tx || !ty) continue
    const enter = Math.max(tx.enter, ty.enter)
    // The overlap intervals are open: shared edges and a single grazing instant are legal.
    if (enter >= Math.min(tx.leave, ty.leave) || enter > time) continue
    if (enter < time) {
      time = enter
      stopX = stopY = undefined
    }
    if (tx.enter === time) stopX = tx.edge
    if (ty.enter === time) stopY = ty.edge
  }

  function frameAt(t: number, edgeX?: number, edgeY?: number): PresetFrame {
    const { a: left, b: right } = x.at(t, edgeX)
    const { a: top, b: bottom } = y.at(t, edgeY)
    return { left, top, right, bottom }
  }

  const blocked = (frame: PresetFrame) =>
    slots.some((slot) => slot.id !== id && overlaps(frame, slot.frame))
  const result = frameAt(time, stopX, stopY)
  if (!blocked(result)) return result

  // A simultaneous graze on another edge can round into a second neighbour. Retreat along
  // the same path to representable, disjoint coordinates. Fixed precision keeps this O(n).
  let safe = 0
  for (let i = 0; i < 53; i++) {
    const mid = (safe + time) / 2
    if (blocked(frameAt(mid))) time = mid
    else safe = mid
  }
  return frameAt(safe)
}
