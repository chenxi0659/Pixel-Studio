import { Point, util, type Canvas, type FabricObject } from 'fabric'
import { getAsset } from '../assets'
import { redactionLayers, resolveRedaction } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer, RedactionLayer, UV } from '../model'
import { finishFieldEdit, hitSource, localToScene, sourcePoint, sourceToLocal } from './privacy'
import {
  editRedaction,
  hitRedaction,
  redactionBounds,
  type Corner,
  type GeometryEdit,
} from './redactionGeometry'

type Picture = FabricObject & { layer: Layer }
const corners: Corner[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]
const local = (point: Point, source: Layer) =>
  point.transform(util.invertTransform(localToScene(source)))

// CSS pixels in the rotated frame. Preserve the axis signs to keep the same
// source corner under the pointer after either flip. Leave room to drag tiny dots.
export function controlBox(
  source: Layer,
  value: RedactionLayer['value'],
  image: Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>,
  zoom: number,
) {
  const b = redactionBounds(value, image)
  const matrix = sourceToLocal(source)
  const centre = new Point(b.x + b.width / 2, b.y + b.height / 2).transform(matrix)
  const width = Math.sign(matrix[0]) * Math.max(20, Math.abs(matrix[0]) * b.width * zoom)
  const height = Math.sign(matrix[3]) * Math.max(20, Math.abs(matrix[3]) * b.height * zoom)
  return corners.map((corner) => ({
    corner,
    x: centre.x * zoom + (corner.x - 0.5) * width,
    y: centre.y * zoom + (corner.y - 0.5) * height,
  }))
}

function handleAt(child: RedactionLayer, scene: Point, touch: boolean) {
  const { source, value } = child
  const { zoom } = useEditor.getState().view
  const point = local(scene, source).scalarMultiply(zoom)
  let closest: Corner | undefined
  let limit = touch ? 13 : 7
  for (const { x, y, corner } of controlBox(source, value, getAsset(source.assetId).image, zoom)) {
    const distance = Math.hypot(point.x - x, point.y - y)
    if (distance >= limit) continue
    limit = distance
    closest = corner
  }
  return closest
}

function cursor(l: Layer, corner?: Corner) {
  if (!corner) return 'move'
  const diagonal = (corner.x === corner.y) !== (!!l.flipX !== !!l.flipY)
  const angle = Math.round((l.rotation + (diagonal ? 45 : -45)) / 45)
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((angle % 4) + 4) % 4]
}

// Children use the source Picture's render path. Keeping the handles outside
// Fabric's object list also excludes them from marquee, group transforms and snap.
export function attachRedactionControls(canvas: Canvas, objects: ReadonlyMap<string, Picture>) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const capture = { capture: true, signal: abort.signal }
  const hit = document.createElement('canvas').getContext('2d')!
  let drag:
    | {
        pointer: number
        child: RedactionLayer
        picture: Picture
        start: UV
        corner?: Corner
        edit?: GeometryEdit
      }
    | undefined

  function selected() {
    const s = useEditor.getState()
    if (s.tool !== 'select' || s.privacy || s.cropDraft || s.selectedIds.length !== 1) return
    const child = resolveRedaction(s.project.layers, s.selectedId)
    if (
      child?.visible &&
      !child.locked &&
      child.source.opacity &&
      objects.get(child.sourceId)?.selectable
    )
      return child
  }

  function pick(
    target: Layer,
    scene: Point,
    active?: RedactionLayer,
    mode: 'edit' | 'context' = 'edit',
  ) {
    if (!target.redactions?.length || !target.opacity || !objects.get(target.id)?.selectable) return
    // Fabric skips locked objects in searchPossibleTargets. Do not pick a child
    // through a visible picture on top, even when that picture is locked.
    // Context hits already checked the entire stack, including locked pictures.
    if (mode === 'edit') {
      const layers = useEditor.getState().project.layers
      for (let i = layers.length - 1; i >= 0 && layers[i].id !== target.id; i--) {
        const above = layers[i]
        if (above.visible && above.opacity && objects.get(above.id)?.containsPoint(scene)) return
      }
    }
    const p = hitSource(hit, target, local(scene, target))
    if (!p || !target.assetId) return
    const image = getAsset(target.assetId).image
    // A list selection can intentionally target a copy under another cover.
    if (active?.source === target && hitRedaction([active], p, image, mode)) return active
    return hitRedaction(redactionLayers(target), p, image, mode)
  }

  function doubleClick(target: Layer, scene: Point) {
    const s = useEditor.getState()
    if (s.tool !== 'select' || s.privacy || s.cropDraft) return
    const child = pick(target, scene)
    if (child) s.select(child.id)
  }

  function press(e: PointerEvent, target?: Layer) {
    const previous = useEditor.getState()
    if (
      previous.tool !== 'select' ||
      previous.privacy ||
      previous.cropDraft ||
      previous.selectedIds.length > 1
    )
      return false
    if (drag) {
      guard(e)
      return true
    }
    if (!selected() && (!target?.redactions?.length || target.groupId)) return false
    if (e.isPrimary) finishFieldEdit()
    const s = useEditor.getState()
    if (s.tool !== 'select' || s.privacy || s.cropDraft || s.selectedIds.length > 1) return false
    const active = selected()
    if (target) target = objects.get(target.id)?.layer
    const scene = canvas.getScenePoint(e)
    const corner = active && handleAt(active, scene, e.pointerType === 'touch')
    const child = corner ? active : target && pick(target, scene, active)
    // Double-click drills into groups. A normal drag still moves the whole group.
    if (!child || (child.source.groupId && active?.id !== child.id)) return false
    e.preventDefault()
    e.stopImmediatePropagation()
    if (!e.isPrimary || el.closest('[inert]')) return true
    if (s.selectedId !== child.id) s.select(child.id)
    const current = selected()
    const picture = objects.get(child.sourceId)
    if (current?.id !== child.id || !picture || current.source !== child.source) return true
    const start = sourcePoint(local(scene, child.source), child.source, false)
    el.setPointerCapture(e.pointerId)
    drag = { pointer: e.pointerId, picture, child, start, corner }
    s.setRedactionGesture(true)
    canvas.setCursor(cursor(child.source, corner))
    return true
  }

  function update(e: PointerEvent) {
    if (!drag) return
    const { child, picture, corner, start } = drag
    const { source, value, index } = child
    const p = sourcePoint(local(canvas.getScenePoint(e), source), source, false)
    const delta = { x: p.x - start.x, y: p.y - start.y }
    const edit = editRedaction(value, getAsset(source.assetId).image, delta, corner)
    drag.edit = edit
    if (edit) {
      const redactions = source.redactions!.slice()
      redactions[index] = { ...value, ...edit.region, brushSize: edit.brushSize ?? value.brushSize }
      picture.layer = { ...source, redactions }
    } else picture.layer = source
    canvas.requestRenderAll()
  }

  function cancel() {
    if (!drag) return
    const { pointer, picture, child } = drag
    drag = undefined
    picture.layer = child.source
    useEditor.getState().setRedactionGesture(false)
    if (el.hasPointerCapture(pointer)) el.releasePointerCapture(pointer)
    canvas.setCursor(canvas.defaultCursor)
    canvas.requestRenderAll()
  }

  el.addEventListener(
    'pointermove',
    (e) => {
      if (drag) {
        e.stopImmediatePropagation()
        if (e.pointerId === drag.pointer) update(e)
        return
      }
      const active = selected()
      if (!active || e.buttons) return
      const corner = handleAt(active, canvas.getScenePoint(e), e.pointerType === 'touch')
      if (corner) {
        e.stopImmediatePropagation()
        canvas.setCursor(cursor(active.source, corner))
      }
    },
    capture,
  )
  el.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.pointer !== e.pointerId) return
      e.stopImmediatePropagation()
      if (e.button !== 0 || el.closest('[inert]')) return cancel()
      update(e)
      const { child, edit } = drag
      cancel()
      if (edit) useEditor.getState().patchRedaction(child.id, edit)
    },
    capture,
  )
  const lost = (e: PointerEvent) => {
    if (drag?.pointer === e.pointerId) cancel()
  }
  el.addEventListener('pointercancel', lost, capture)
  el.addEventListener('lostpointercapture', lost, capture)
  window.addEventListener('blur', cancel, { signal: abort.signal })
  // The picture shows an uncommitted position. Commands must never export the
  // previous location or mutate the document while this preview is on screen.
  function guard(e: Event) {
    if (!drag) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  for (const name of ['cut', 'copy', 'paste']) window.addEventListener(name, guard, capture)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!drag) return
      guard(e)
      if (e.key === 'Escape') cancel()
    },
    capture,
  )
  const unsubscribe = useEditor.subscribe((s, prev) => {
    if (
      s.project !== prev.project ||
      s.view !== prev.view ||
      s.selectedIds !== prev.selectedIds ||
      s.tool !== prev.tool ||
      s.privacy !== prev.privacy ||
      s.cropDraft !== prev.cropDraft
    )
      cancel()
  })
  const off = canvas.on('after:render', ({ ctx }) => {
    if (ctx !== canvas.getContext()) return
    const child = selected()
    if (!child) return
    const { source } = child
    const { zoom } = useEditor.getState().view
    const value = drag?.picture.layer.redactions?.[child.index] ?? child.value
    const box = controlBox(source, value, getAsset(source.assetId).image, zoom)
    ctx.save()
    ctx.transform(...canvas.viewportTransform)
    ctx.transform(...localToScene(source))
    ctx.scale(1 / zoom, 1 / zoom)
    ctx.beginPath()
    for (const p of box) ctx.lineTo(p.x, p.y)
    ctx.closePath()
    ctx.strokeStyle = ctx.fillStyle = '#fff'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.strokeStyle = '#7165f5'
    ctx.lineWidth = 1.5
    ctx.stroke()
    for (const p of box) {
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8)
      ctx.strokeRect(p.x - 4, p.y - 4, 8, 8)
    }
    ctx.restore()
  })
  return {
    press,
    doubleClick,
    contextHit: (layer: Layer, scene: Point, active?: RedactionLayer) =>
      pick(layer, scene, active, 'context'),
    cancel,
    dispose() {
      abort.abort()
      unsubscribe()
      off()
      cancel()
    },
  }
}
