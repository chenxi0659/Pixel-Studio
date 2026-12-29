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

function crossing(start: number, edge: number, speed: number) {
  return { start, edge, speed, time: (edge - start) / speed }
}
type Crossing = ReturnType<typeof crossing>

// All finite doubles share the unit 2^-1074. Recover the integer coefficient only
// when rounding the subtraction and division could change the order of two events.
function units(value: number) {
  const bits = new DataView(new ArrayBuffer(8))
  bits.setFloat64(0, Math.abs(value))
  const raw = bits.getBigUint64(0)
  const exponent = raw >> 52n
  const mantissa = raw & ((1n << 52n) - 1n)
  const magnitude = exponent ? ((1n << 52n) | mantissa) << (exponent - 1n) : mantissa
  return value < 0 ? -magnitude : magnitude
}

function compare(a: Crossing, b: Crossing) {
  if (a === b || (a.edge === a.start && b.edge === b.start)) return 0
  const diff = a.time - b.time
  if (Math.abs(diff) > 4 * Number.EPSILON * Math.max(a.time, b.time)) return diff
  // Subtract after conversion: even the two distances can round to the same value.
  const lhs = (units(a.edge) - units(a.start)) * units(b.speed)
  const rhs = (units(b.edge) - units(b.start)) * units(a.speed)
  const sign = lhs < rhs ? -1 : lhs > rhs ? 1 : 0
  return Math.sign(a.speed) === Math.sign(b.speed) ? sign : -sign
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
    const enter = high <= min ? crossing(high, min, d) : low >= max ? crossing(low, max, d) : null
    const leave =
      end.b <= min ? crossing(high, min, d) : end.a >= max ? crossing(low, max, d) : null
    return { enter, leave }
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
  let first: Crossing | undefined
  let stopX: number | undefined
  let stopY: number | undefined
  for (const slot of slots) {
    if (slot.id === id) continue
    const { left, right, top, bottom } = slot.frame
    const tx = x.interval(left, right)
    const ty = y.interval(top, bottom)
    if (!tx || !ty) continue
    // The overlap intervals are open: shared edges and a single grazing instant are legal.
    if (tx.enter && ty.leave && compare(tx.enter, ty.leave) >= 0) continue
    if (ty.enter && tx.leave && compare(ty.enter, tx.leave) >= 0) continue
    const enter = tx.enter && (!ty.enter || compare(tx.enter, ty.enter) >= 0) ? tx.enter : ty.enter
    if (!enter) continue
    const order = first ? compare(enter, first) : -1
    if (order > 0) continue
    if (order < 0) {
      first = enter
      stopX = stopY = undefined
    }
    if (tx.enter && !compare(tx.enter, enter)) stopX = tx.enter.edge
    if (ty.enter && !compare(ty.enter, enter)) stopY = ty.enter.edge
  }

  function frameAt(t: number, edgeX?: number, edgeY?: number): PresetFrame {
    const { a: left, b: right } = x.at(t, edgeX)
    const { a: top, b: bottom } = y.at(t, edgeY)
    return { left, top, right, bottom }
  }

  const blocked = (frame: PresetFrame) =>
    slots.some((slot) => slot.id !== id && overlaps(frame, slot.frame))
  let time = first?.time ?? 1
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
