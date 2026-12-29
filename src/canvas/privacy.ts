import { Point, util, type Canvas, type TMat2D } from 'fabric'
import type { Layer, Privacy, Region, UV } from '../model'
import { getAsset } from '../assets'
import { useEditor } from '../core/store'
import { whole } from '../core/crop'
import { isImageLayer } from '../core/references'
import { shape } from '../render'

// The mask rotates only the clipping path. Source mapping follows drawLayer's
// inner translation and signed zoom, then the outer frame's rigid transform.
export function sourceToLocal(l: Layer): TMat2D {
  const c = l.crop ?? whole
  const zoom = l.mask ? (l.innerZoom ?? 1) : 1
  const sx = (l.width * zoom * (l.flipX ? -1 : 1)) / c.width
  const sy = (l.height * zoom * (l.flipY ? -1 : 1)) / c.height
  const tx = l.mask ? (l.innerX ?? 0) * l.width : 0
  const ty = l.mask ? (l.innerY ?? 0) * l.height : 0
  return [sx, 0, 0, sy, tx - sx * (c.x + c.width / 2), ty - sy * (c.y + c.height / 2)]
}

export function localToScene(l: Layer) {
  return util.composeMatrix({ translateX: l.x, translateY: l.y, angle: l.rotation })
}
export function rectBetween(start: UV, end: UV) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x),
    height: Math.abs(start.y - end.y),
  }
}
function sourcePoint(p: Point, l: Layer, clip: boolean) {
  const q = p.transform(util.invertTransform(sourceToLocal(l)))
  if (!clip) return q
  return { x: Math.max(0, Math.min(1, q.x)), y: Math.max(0, Math.min(1, q.y)) }
}
function current() {
  const { privacy, project, selectedId } = useEditor.getState()
  const layer = privacy && project.layers.find((l) => l.id === selectedId)
  if (layer && layer.visible && !layer.locked) return { layer, privacy }
}
function maskRadians(l: Layer) {
  return l.mask ? ((l.maskAngle ?? 0) * Math.PI) / 180 : 0
}

function draw(
  ctx: CanvasRenderingContext2D,
  l: Layer,
  region: Region,
  p: Privacy,
  preview: boolean,
) {
  if (!isImageLayer(l)) return
  const { image } = getAsset(l.assetId)
  const w = image.naturalWidth,
    h = image.naturalHeight
  const m = sourceToLocal(l)
  ctx.save()
  ctx.beginPath()
  ctx.rect(-l.width / 2, -l.height / 2, l.width, l.height)
  ctx.clip()
  const angle = maskRadians(l)
  ctx.rotate(angle)
  shape(ctx, l.mask ?? 'rect', l.width, l.height)
  ctx.clip()
  ctx.rotate(-angle)
  ctx.transform(...m)
  ctx.beginPath()
  ctx.rect(0, 0, 1, 1)
  ctx.clip()
  ctx.scale(1 / w, 1 / h)
  ctx.fillStyle = ctx.strokeStyle = p.effect === 'solid' ? p.color : '#7165f5'
  if (region.kind === 'rect') {
    const r = region.rect
    ctx.beginPath()
    ctx.rect(r.x * w, r.y * h, r.width * w, r.height * h)
    if (preview) {
      ctx.globalAlpha = 0.65
      ctx.fill()
    }
    const line =
      1.5 / Math.max(Math.abs(m[0]) / w, Math.abs(m[3]) / h) / useEditor.getState().view.zoom
    ctx.globalAlpha = 1
    ctx.lineWidth = line
    ctx.strokeStyle = '#18181b'
    ctx.stroke()
    ctx.strokeStyle = '#fff'
    ctx.setLineDash([line * 3, line * 3])
    ctx.stroke()
  } else {
    const first = region.points[0]
    ctx.globalAlpha = preview ? 0.7 : 0.3
    if (!preview) ctx.strokeStyle = '#867aff'
    ctx.lineWidth = p.brushSize
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(first.x * w, first.y * h)
    for (const point of region.points) ctx.lineTo(point.x * w, point.y * h)
    ctx.stroke()
  }
  ctx.restore()
}

export function attachPrivacy(canvas: Canvas) {
  const el = canvas.upperCanvasEl,
    abort = new AbortController(),
    options = { capture: true, signal: abort.signal }
  const hit = document.createElement('canvas').getContext('2d')!
  let drag: { id: number; start: UV; region: Region } | undefined
  function cancel() {
    if (!drag) return
    const id = drag.id
    drag = undefined
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
    canvas.requestRenderAll()
  }
  function local(e: PointerEvent, l: Layer) {
    return canvas.getScenePoint(e).transform(util.invertTransform(localToScene(l)))
  }
  el.addEventListener(
    'pointerdown',
    (e) => {
      const state = current()
      if (!state || e.button !== 0) return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (!e.isPrimary || drag) return
      const { layer: l, privacy: p } = state
      const point = local(e, l)
      if (Math.abs(point.x) > l.width / 2 || Math.abs(point.y) > l.height / 2) return
      if (l.mask) {
        shape(hit, l.mask, l.width, l.height)
        const q = point.rotate(-maskRadians(l))
        if (!hit.isPointInPath(q.x, q.y)) return
      }
      const q = sourcePoint(point, l, false)
      if (q.x < 0 || q.y < 0 || q.x > 1 || q.y > 1) return
      const start = { x: q.x, y: q.y }
      drag = {
        id: e.pointerId,
        start,
        region:
          p.kind === 'brush'
            ? { kind: 'brush', points: [start] }
            : { kind: 'rect', rect: rectBetween(start, start) },
      }
      el.setPointerCapture(e.pointerId)
      canvas.requestRenderAll()
    },
    options,
  )
  function update(e: PointerEvent, l: Layer) {
    if (!drag || e.pointerId !== drag.id) return
    const end = sourcePoint(local(e, l), l, true)
    const region = drag.region
    if (region.kind === 'rect') region.rect = rectBetween(drag.start, end)
    else {
      const last = region.points[region.points.length - 1]
      if (last.x !== end.x || last.y !== end.y) region.points.push(end)
    }
    canvas.requestRenderAll()
  }
  el.addEventListener(
    'pointermove',
    (e) => {
      const state = current()
      if (!state) return
      e.stopImmediatePropagation()
      canvas.setCursor('crosshair')
      if (drag) update(e, state.layer)
    },
    options,
  )
  el.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.id !== e.pointerId) return
      e.stopImmediatePropagation()
      const state = current()
      if (state) update(e, state.layer)
      const { region } = drag
      cancel()
      if (state) useEditor.getState().addRedaction(region)
    },
    options,
  )
  el.addEventListener('lostpointercapture', cancel, options)
  el.addEventListener('pointercancel', cancel, options)
  window.addEventListener('blur', cancel, options)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!drag) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') cancel()
    },
    options,
  )
  const unsubscribe = useEditor.subscribe((s, prev) => {
    if (s.privacy !== prev.privacy || s.project !== prev.project || s.view !== prev.view) cancel()
    if (!s.privacy && prev.privacy) canvas.setCursor(canvas.defaultCursor)
  })
  const off = canvas.on('after:render', ({ ctx }) => {
    const state = current()
    if (!state || ctx !== canvas.getContext()) return
    const { layer: l, privacy: p } = state
    const region = drag?.region ?? l.redactions?.find((r) => r.id === p.activeId)
    ctx.save()
    ctx.transform(...canvas.viewportTransform)
    ctx.transform(...localToScene(l))
    ctx.strokeStyle = '#8c80ff'
    ctx.lineWidth = 1 / useEditor.getState().view.zoom
    ctx.strokeRect(-l.width / 2, -l.height / 2, l.width, l.height)
    if (region) draw(ctx, l, region, p, !!drag)
    ctx.restore()
  })
  return () => {
    abort.abort()
    unsubscribe()
    off()
    cancel()
  }
}
