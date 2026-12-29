import type { Align, Change, Layer, Project } from '../model'
import { selectionUnitKey } from './references'
function box(l: Layer) {
  const a = (l.rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a))
  const w = (l.width * c + l.height * s) / 2,
    h = (l.width * s + l.height * c) / 2
  return { left: l.x - w, right: l.x + w, top: l.y - h, bottom: l.y + h }
}
function bounds(layers: Layer[]) {
  const boxes = layers.map(box)
  const left = Math.min(...boxes.map((b) => b.left)),
    right = Math.max(...boxes.map((b) => b.right))
  const top = Math.min(...boxes.map((b) => b.top)),
    bottom = Math.max(...boxes.map((b) => b.bottom))
  return { left, top, right, bottom, center: (left + right) / 2, middle: (top + bottom) / 2 }
}
export function layout(project: Project, items: Layer[], mode: Align) {
  const groups = new Map<string, Layer[]>()
  for (const l of items) {
    const k = selectionUnitKey(l)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(l)
  }
  const units = [...groups.values()].map((layers) => ({ layers, ...bounds(layers) }))
  const updates: Record<string, Change> = Object.create(null)
  const horizontal = ['left', 'right', 'center', 'spaceX'].includes(mode)
  function move(layers: Layer[], delta: number) {
    if (Math.abs(delta) < 1e-8) return
    for (const l of layers) updates[l.id] = horizontal ? { x: l.x + delta } : { y: l.y + delta }
  }
  if (mode === 'spaceX' || mode === 'spaceY') {
    if (units.length < 3) return updates
    const [start, end] = horizontal ? (['left', 'right'] as const) : (['top', 'bottom'] as const)
    units.sort((a, b) => a[start] - b[start])
    const gap =
      (units[units.length - 1][end] -
        units[0][start] -
        units.reduce((sum, u) => sum + u[end] - u[start], 0)) /
      (units.length - 1)
    let pos = units[0][start]
    for (const u of units) {
      move(u.layers, pos - u[start])
      pos += u[end] - u[start] + gap
    }
  } else {
    const target =
      units.length === 1
        ? {
            left: 0,
            right: project.width,
            top: 0,
            bottom: project.height,
            center: project.width / 2,
            middle: project.height / 2,
          }
        : bounds(items)
    for (const u of units) move(u.layers, target[mode] - u[mode])
  }
  return updates
}
