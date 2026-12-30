import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { drawProject } from '../composite'
import type { Project, ExportRegion, UV } from '../model'
import { dragRegion, type RegionHandle } from '../export/regionGesture'
import { exportError } from '../export/geometry'

const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const

export function RegionPreview({
  board,
  region,
  change,
}: {
  board: Project
  region: ExportRegion
  change: (value: ExportRegion) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<{
    id: number
    start: UV
    original: ExportRegion
    handle: RegionHandle
    rollback: () => void
  } | null>(null)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const el = canvas.current!
    const ratio = Math.min(1, 1200 / Math.max(board.width, board.height))
    el.width = Math.max(1, Math.round(board.width * ratio))
    el.height = Math.max(1, Math.round(board.height * ratio))
    try {
      const ctx = el.getContext('2d')
      if (!ctx) throw Error()
      const a = el.width / board.width,
        d = el.height / board.height
      ctx.setTransform(a, 0, 0, d, 0, 0)
      drawProject(ctx, board, { a, d, e: 0, f: 0 })
      setFailed(false)
    } catch {
      el.width = 0
      setFailed(true)
    }
    function cancel() {
      gesture.current?.rollback()
    }
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      el.width = el.height = 0
    }
  }, [board])
  const valid = !exportError(board, { width: 1, height: 1, region })
  const whole = region.width === board.width && region.height === board.height
  function point(e: PointerEvent) {
    const r = canvas.current!.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) * board.width) / r.width,
      y: ((e.clientY - r.top) * board.height) / r.height,
    }
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || gesture.current || failed || !valid) return
    const target = e.target as HTMLElement
    const handle = e.altKey
      ? 'move'
      : e.shiftKey
        ? 'new'
        : (handles.find((h) => h === target.dataset.handle) ??
          (!whole && target.closest('.ps-region-box') ? 'move' : 'new'))
    const id = e.pointerId,
      owner = e.currentTarget
    owner.setPointerCapture(id)
    gesture.current = {
      id,
      start: point(e),
      original: region,
      handle,
      rollback() {
        gesture.current = null
        change(region)
        if (owner.hasPointerCapture(id)) owner.releasePointerCapture(id)
      },
    }
  }
  function update(e: PointerEvent, finish = false) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (finish) gesture.current = null
    change(dragRegion(board, g.original, g.handle, g.start, point(e)))
  }
  function cancel(e: PointerEvent) {
    if (gesture.current?.id === e.pointerId) gesture.current.rollback()
  }
  const ratio = board.width / board.height
  return (
    <aside className="ps-region-preview">
      <div className="ps-region-stage">
        <div
          className="ps-region-board"
          style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 46 + 'vh)' }}
          onPointerDown={begin}
          onPointerMove={(e) => update(e)}
          onPointerUp={(e) => update(e, true)}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
        >
          <canvas ref={canvas} aria-label="画板合成预览" />
          {valid && !failed && (
            <div
              className="ps-region-box"
              style={{
                left: (100 * region.x) / board.width + '%',
                top: (100 * region.y) / board.height + '%',
                width: (100 * region.width) / board.width + '%',
                height: (100 * region.height) / board.height + '%',
                cursor: whole ? 'crosshair' : 'move',
              }}
            >
              {handles.map((h) => (
                <i
                  key={h}
                  data-handle={h}
                  style={{
                    cursor: h + '-resize',
                    left: h.includes('w') ? 0 : h.includes('e') ? '100%' : '50%',
                    top: h.includes('n') ? 0 : h.includes('s') ? '100%' : '50%',
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <p>
        {failed
          ? '预览合成失败，请使用数字输入。'
          : valid
            ? '拖动框选，拖拽边角调整。框内或按住 Alt 拖动可移动，Shift 重新框选。'
            : '请先修正区域坐标或尺寸。'}
      </p>
    </aside>
  )
}
