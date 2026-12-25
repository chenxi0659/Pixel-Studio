import { Point, util, type Canvas } from 'fabric'
import { protectedSource } from '../privacy'
import { getAsset } from '../assets'
import { fullFrame } from '../core/crop'
import { useEditor } from '../core/store'
import type { Crop } from '../model'
import { toViewport } from './coordinates'

function frame() {
  const { project, cropDraft, selectedId, view, cropRatio } = useEditor.getState()
  if (!cropDraft) return
  const layer = project.layers.find((l) => l.id === selectedId)
  if (!layer) return
  const full = fullFrame(layer)
  const p = toViewport(full, view)
  const matrix = util.composeMatrix({
    translateX: p.x,
    translateY: p.y,
    angle: full.rotation,
    flipX: full.flipX,
    flipY: full.flipY,
  })
  return {
    matrix,
    crop: cropDraft,
    width: full.width * view.zoom,
    height: full.height * view.zoom,
    full,
    ratio: cropRatio,
  }
}
type Frame = NonNullable<ReturnType<typeof frame>>
type XY = { x: number; y: number }
const corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]
function bounds({ crop: c, width: w, height: h }: Frame) {
  return { x: (c.x - 0.5) * w, y: (c.y - 0.5) * h, width: c.width * w, height: c.height * h }
}
function hit(f: Frame, p: XY, redraw: boolean) {
  if (redraw) return -2
  const b = bounds(f)
  const i = corners.findIndex(
    ([x, y]) => Math.hypot(p.x - b.x - x * b.width, p.y - b.y - y * b.height) < 10,
  )
  if (i !== -1) return i
  // The initial full-image region cannot be moved. Drag anywhere to draw a new one.
  if (f.crop.width === 1 && f.crop.height === 1) return -2
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height ? -1 : -2
}
function paint(ctx: CanvasRenderingContext2D, f: Frame) {
  const { width: w, height: h, matrix, full } = f
  ctx.save()
  ctx.fillStyle = 'rgba(12,12,20,.62)'
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.transform(...matrix)
  if (!full.assetId) {
    ctx.restore()
    return
  }
  ctx.drawImage(protectedSource(full, getAsset(full.assetId).image), -w / 2, -h / 2, w, h)
  const b = bounds(f)
  ctx.beginPath()
  ctx.rect(-w / 2, -h / 2, w, h)
  ctx.rect(b.x, b.y, b.width, b.height)
  ctx.fillStyle = 'rgba(10,10,15,.52)'
  ctx.fill('evenodd')
  ctx.translate(b.x, b.y)
  ctx.strokeStyle = '#fff'
  ctx.strokeRect(0, 0, b.width, b.height)
  ctx.beginPath()
  for (const k of [1 / 3, 2 / 3]) {
    ctx.moveTo(k * b.width, 0)
    ctx.lineTo(k * b.width, b.height)
    ctx.moveTo(0, k * b.height)
    ctx.lineTo(b.width, k * b.height)
  }
  ctx.strokeStyle = '#ffffff99'
  ctx.stroke()
  for (const [x, y] of corners) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(x * b.width - 4, y * b.height - 4, 8, 8)
    ctx.strokeStyle = '#7165f5'
    ctx.strokeRect(x * b.width - 4, y * b.height - 4, 8, 8)
  }
  ctx.restore()
}
const limit = (v: number, max: number) => Math.min(max, Math.max(0, v))
function normalized(p: XY, f: Frame) {
  return { x: limit(p.x / f.width + 0.5, 1), y: limit(p.y / f.height + 0.5, 1) }
}
export function dragCrop(c: Crop, start: XY, end: XY, handle: number, ratio: number | null): Crop {
  if (handle === -1)
    return {
      ...c,
      x: limit(c.x + end.x - start.x, 1 - c.width),
      y: limit(c.y + end.y - start.y, 1 - c.height),
    }
  const a =
    handle < 0
      ? start
      : {
          x: c.x + (1 - corners[handle][0]) * c.width,
          y: c.y + (1 - corners[handle][1]) * c.height,
        }
  let width = Math.abs(end.x - a.x),
    height = Math.abs(end.y - a.y)
  if (ratio) {
    const maxW = end.x < a.x ? a.x : 1 - a.x,
      maxH = end.y < a.y ? a.y : 1 - a.y
    width = Math.min(maxW, maxH * ratio, Math.max(width, height * ratio))
    height = width / ratio
  }
  return { x: end.x < a.x ? a.x - width : a.x, y: end.y < a.y ? a.y - height : a.y, width, height }
}
export function attachCrop(canvas: Canvas) {
  const target = canvas.upperCanvasEl
  const abort = new AbortController()
  const options = { capture: true, signal: abort.signal }
  let drag: { handle: number; start: XY; crop: Crop; id: number } | undefined
  const local = (event: PointerEvent, f: Frame) =>
    new Point(canvas.getViewportPoint(event)).transform(util.invertTransform(f.matrix))
  canvas.on('after:render', ({ ctx }) => {
    const f = frame()
    if (f && ctx === canvas.getContext()) paint(ctx, f)
  })
  target.addEventListener(
    'pointerdown',
    (e) => {
      const f = frame()
      if (!f || e.button !== 0) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const p = local(e, f)
      drag = {
        handle: hit(f, p, e.shiftKey),
        start: normalized(p, f),
        crop: f.crop,
        id: e.pointerId,
      }
      target.setPointerCapture(e.pointerId)
    },
    options,
  )
  target.addEventListener(
    'pointermove',
    (e) => {
      const f = frame()
      if (!f) return
      e.stopImmediatePropagation()
      const p = local(e, f)
      canvas.setCursor(hit(f, p, e.shiftKey) === -1 ? 'move' : 'crosshair')
      if (drag?.id !== e.pointerId) return
      // Convert the requested output aspect into normalized source coordinates.
      const c = dragCrop(
        drag.crop,
        drag.start,
        normalized(p, f),
        drag.handle,
        f.ratio ? (f.ratio * f.height) / f.width : null,
      )
      if (c.width * f.full.width >= 1 && c.height * f.full.height >= 1)
        useEditor.getState().setCropDraft(c)
    },
    options,
  )
  target.addEventListener(
    'lostpointercapture',
    () => {
      drag = undefined
    },
    options,
  )
  return () => abort.abort()
}
