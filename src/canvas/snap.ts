import type { Canvas, FabricObject } from 'fabric'
import { useEditor } from '../core/store'
function axis(start: number, size: number) {
  return [start, start + size / 2, start + size]
}
function nearest(values: number[], targets: number[], limit: number) {
  let match
  for (const value of values)
    for (const guide of targets) {
      const delta = guide - value
      if (Math.abs(delta) < limit) {
        match = { delta, guide }
        limit = Math.abs(delta)
      }
    }
  return match
}
export function attachSnap(canvas: Canvas) {
  let x: number | undefined, y: number | undefined
  const clear = () => {
    x = y = undefined
  }
  canvas.on('mouse:up', () => {
    clear()
    canvas.requestRenderAll()
  })
  canvas.on('object:moving', ({ target, e }) => {
    clear()
    const { project, view, snap } = useEditor.getState()
    if (!snap || e.altKey) return
    const xs = axis(0, project.width),
      ys = axis(0, project.height)
    const selected = new Set<FabricObject>(canvas.getActiveObjects())
    for (const obj of canvas.getObjects()) {
      if (!obj.visible || selected.has(obj)) continue
      const b = obj.getBoundingRect()
      xs.push(...axis(b.left, b.width))
      ys.push(...axis(b.top, b.height))
    }
    target.setCoords()
    const b = target.getBoundingRect()
    const dx = nearest(axis(b.left, b.width), xs, 5 / view.zoom)
    const dy = nearest(axis(b.top, b.height), ys, 5 / view.zoom)
    x = dx?.guide
    y = dy?.guide
    target.set({ left: target.left + (dx?.delta ?? 0), top: target.top + (dy?.delta ?? 0) })
    target.setCoords()
  })
  canvas.on('after:render', ({ ctx }) => {
    if (x === undefined && y === undefined) return
    const { view } = useEditor.getState()
    ctx.save()
    ctx.strokeStyle = '#ec4899'
    ctx.beginPath()
    if (x !== undefined) {
      const a = x * view.zoom + view.x
      ctx.moveTo(a, 0)
      ctx.lineTo(a, canvas.height)
    }
    if (y !== undefined) {
      const a = y * view.zoom + view.y
      ctx.moveTo(0, a)
      ctx.lineTo(canvas.width, a)
    }
    ctx.stroke()
    ctx.restore()
  })
  return clear
}
