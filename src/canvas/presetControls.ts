import type { Canvas } from 'fabric'
import { projectPresetFrame } from '../core/preset'
import { useEditor } from '../core/store'
import type {
  PresetEdit,
  PresetFrame,
  PresetHandle,
  PresetMask,
  PresetParent,
  UV,
  View,
} from '../model'
import { snapPicture, snapZoom, type Guides } from './presetSnap'
import { toProject } from './coordinates'
import { finishFieldEdit } from './privacy'

function inside(frame: PresetFrame, point: UV) {
  return (
    point.x >= frame.left &&
    point.x <= frame.right &&
    point.y >= frame.top &&
    point.y <= frame.bottom
  )
}

export function hitPresetBackground(preset: PresetMask, scene: UV) {
  const { background, backgroundFrame } = preset
  if (background.kind === 'transparent') return false
  if (background.kind === 'image' && (!background.image.visible || !background.image.opacity))
    return false
  return inside(projectPresetFrame(preset, backgroundFrame), scene)
}

function local(preset: PresetMask, scene: UV) {
  return { x: (scene.x - preset.x) / preset.scale, y: (scene.y - preset.y) / preset.scale }
}

export function presetWindowAt(preset: PresetMask, scene: UV) {
  const point = local(preset, scene)
  return preset.windows.find((item) => inside(item.frame, point))?.id
}

function activeBox(edit: PresetEdit, view: View) {
  const { preset } = edit.parent
  const item = preset.windows.find((w) => w.id === edit.windowId)
  if (!item) return
  const box = projectPresetFrame(preset, item.frame)
  return {
    left: view.x + view.zoom * box.left,
    top: view.y + view.zoom * box.top,
    right: view.x + view.zoom * box.right,
    bottom: view.y + view.zoom * box.bottom,
  }
}

// Space the handles in CSS pixels even when the visible opening is only one
// pixel wide. The frame itself and its move hit area stay at their true size.
function handles(box: PresetFrame) {
  const x = (box.left + box.right) / 2
  const y = (box.top + box.bottom) / 2
  const w = Math.max(14, (box.right - box.left) / 2)
  const h = Math.max(14, (box.bottom - box.top) / 2)
  return [
    { handle: 'nw', x: x - w, y: y - h },
    { handle: 'n', x, y: y - h },
    { handle: 'ne', x: x + w, y: y - h },
    { handle: 'e', x: x + w, y },
    { handle: 'se', x: x + w, y: y + h },
    { handle: 's', x, y: y + h },
    { handle: 'sw', x: x - w, y: y + h },
    { handle: 'w', x: x - w, y },
  ] as const
}

export function hitPreset(edit: PresetEdit, view: View, point: UV, touch: boolean) {
  const box = activeBox(edit, view)
  if (box && edit.target === 'window') {
    let radius = touch ? 13 : 7
    let handle: PresetHandle | undefined
    for (const p of handles(box)) {
      const distance = Math.hypot(p.x - point.x, p.y - point.y)
      if (distance >= radius) continue
      handle = p.handle
      radius = distance
    }
    if (handle) return { id: edit.windowId, handle }
  }
  const id = presetWindowAt(edit.parent.preset, toProject(point, view))
  if (id) return { id, handle: 'move' as const }
}

function paint(ctx: CanvasRenderingContext2D, edit: PresetEdit, view: View, guides: Guides) {
  const box = activeBox(edit, view)
  if (!box) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top)
  ctx.strokeStyle = ctx.fillStyle = '#fff'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.strokeStyle = '#7165f5'
  ctx.lineWidth = 1.5
  if (edit.target === 'image') ctx.setLineDash([5, 4])
  ctx.stroke()
  if (edit.target === 'window') {
    for (const { x, y } of handles(box)) {
      ctx.fillRect(x - 4, y - 4, 8, 8)
      ctx.strokeRect(x - 4, y - 4, 8, 8)
    }
  }
  if (edit.target === 'image') {
    const p = edit.parent.preset
    const { x, y } = guides
    ctx.beginPath()
    ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top)
    ctx.clip()
    ctx.setLineDash([])
    ctx.strokeStyle = '#ec4899'
    ctx.lineWidth = 2
    ctx.beginPath()
    if (x !== undefined) {
      const at = view.x + view.zoom * (p.x + p.scale * x)
      ctx.moveTo(at, box.top)
      ctx.lineTo(at, box.bottom)
    }
    if (y !== undefined) {
      const at = view.y + view.zoom * (p.y + p.scale * y)
      ctx.moveTo(box.left, at)
      ctx.lineTo(box.right, at)
    }
    ctx.stroke()
  }
  ctx.restore()
}

type Drag = {
  last?: UV
  pointer: number
  parent: PresetParent
  target: PresetEdit['target']
  handle: PresetHandle
  anchor: UV
  start: UV
  scale: number
}

function cursor(handle: PresetHandle, target: PresetEdit['target']) {
  if (handle === 'move') return target === 'image' ? 'grab' : 'move'
  return `${handle}-resize`
}

// The store owns both the temporary parent and the gesture's starting snapshot.
export function attachPresetControls(
  canvas: Pick<
    Canvas,
    'upperCanvasEl' | 'setCursor' | 'defaultCursor' | 'on' | 'getContext' | 'requestRenderAll'
  >,
) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const capture = { capture: true, signal: abort.signal }
  let guides: Guides = {}
  let drag: Drag | undefined
  let wheel:
    { parent: PresetParent; anchor: UV; factor: number; delta: UV; timer?: number } | undefined
  const blocked = () =>
    el.closest('[inert]') || document.querySelector('[role=dialog],[role=alertdialog],[role=menu]')
  const viewport = (event: MouseEvent) => {
    const { left, top } = el.getBoundingClientRect()
    return { x: event.clientX - left, y: event.clientY - top }
  }

  function finish(cancel: boolean) {
    const parent = drag?.parent ?? wheel?.parent
    if (!parent) return
    guides = {}
    canvas.requestRenderAll()
    if (wheel) {
      window.clearTimeout(wheel.timer)
      wheel = undefined
    }
    if (drag) {
      const { pointer } = drag
      drag = undefined
      if (el.hasPointerCapture(pointer)) el.releasePointerCapture(pointer)
      canvas.setCursor(canvas.defaultCursor)
    }
    const s = useEditor.getState()
    // Esc may already have ended the gesture in the shortcut handler.
    if (s.presetGesture === parent) s.finishPresetGesture(cancel)
  }
  const cancel = () => finish(true)
  const commitWheel = () => {
    if (wheel) finish(false)
  }

  // Settle before navigation handles a new press or a shortcut reads history.
  window.addEventListener('pointerdown', commitWheel, capture)
  window.addEventListener(
    'keydown',
    (e) => {
      if (wheel && !['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) commitWheel()
    },
    capture,
  )

  el.addEventListener(
    'pointerdown',
    (e) => {
      if (!useEditor.getState().presetEdit) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (drag || !e.isPrimary || e.button !== 0 || e.buttons !== 1 || blocked()) return
      finishFieldEdit()
      const { presetEdit, view, selectPresetWindow } = useEditor.getState()
      if (!presetEdit || blocked()) return
      const start = viewport(e)
      const hit = hitPreset(presetEdit, view, start, e.pointerType === 'touch')
      if (!hit) return
      if (hit.id !== presetEdit.windowId) selectPresetWindow(hit.id, presetEdit.target)
      const s = useEditor.getState()
      const image = s.presetEdit?.parent.preset.windows.find((item) => item.id === hit.id)?.image
      if (
        s.presetEdit?.windowId !== hit.id ||
        !image?.visible ||
        image.locked ||
        !s.beginPresetGesture()
      )
        return
      const parent = useEditor.getState().presetGesture
      if (!parent) return
      drag = {
        pointer: e.pointerId,
        parent,
        target: presetEdit.target,
        handle: hit.handle,
        anchor: local(parent.preset, toProject(start, view)),
        start: { x: e.clientX, y: e.clientY },
        scale: view.zoom * parent.preset.scale,
      }
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // A release during inspector blur can invalidate the pointer ID.
        return cancel()
      }
      canvas.setCursor(drag.target === 'image' ? 'grabbing' : cursor(hit.handle, drag.target))
    },
    capture,
  )

  function preview(e: PointerEvent, active: Drag) {
    const { start, scale, handle, target } = active
    const delta = { x: (e.clientX - start.x) / scale, y: (e.clientY - start.y) / scale }
    if (target === 'window')
      return useEditor.getState().previewPresetGesture({ kind: 'window', handle, delta })
    active.last = delta
    moveImage(active, delta, e.altKey)
  }
  function moveImage(active: Drag, delta: UV, alt: boolean) {
    const s = useEditor.getState()
    const item = active.parent.preset.windows.find((w) => w.id === s.presetEdit?.windowId)
    const aligned =
      s.snap && !alt && item && (delta.x || delta.y)
        ? snapPicture(item, delta, active.scale)
        : undefined
    guides = aligned?.guides ?? {}
    s.previewPresetGesture({
      kind: 'image',
      anchor: active.anchor,
      factor: 1,
      delta: aligned?.delta ?? delta,
    })
    canvas.requestRenderAll()
  }
  function bypass(e: KeyboardEvent) {
    if (e.key !== 'Alt' || !drag?.last || e.repeat) return
    e.preventDefault()
    moveImage(drag, drag.last, e.type === 'keydown')
  }
  window.addEventListener('keydown', bypass, capture)
  window.addEventListener('keyup', bypass, capture)

  el.addEventListener(
    'pointermove',
    (e) => {
      const { presetEdit, view } = useEditor.getState()
      if (!presetEdit) return
      e.stopImmediatePropagation()
      if (drag) {
        if (drag.pointer !== e.pointerId) return
        if (!e.isPrimary || e.buttons !== 1 || blocked()) return cancel()
        return preview(e, drag)
      }
      const hit = hitPreset(presetEdit, view, viewport(e), e.pointerType === 'touch')
      canvas.setCursor(hit ? cursor(hit.handle, presetEdit.target) : canvas.defaultCursor)
    },
    capture,
  )
  el.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.pointer !== e.pointerId) return
      e.stopImmediatePropagation()
      if (!e.isPrimary || e.button !== 0 || e.buttons || blocked()) return cancel()
      preview(e, drag)
      finish(false)
    },
    capture,
  )
  const lost = (e: PointerEvent) => {
    if (drag?.pointer === e.pointerId) cancel()
  }
  el.addEventListener('lostpointercapture', lost, capture)
  window.addEventListener('pointercancel', lost, capture)
  window.addEventListener('blur', cancel, { signal: abort.signal })
  document.addEventListener('focusin', cancel, capture)
  const unsubscribe = useEditor.subscribe((s, old) => {
    const parent = drag?.parent ?? wheel?.parent
    if (parent && (s.presetGesture !== parent || s.view !== old.view || !s.presetEdit)) cancel()
    if (old.presetEdit && !s.presetEdit) canvas.setCursor(canvas.defaultCursor)
  })
  const off = canvas.on('after:render', ({ ctx }) => {
    const { presetEdit, view } = useEditor.getState()
    if (presetEdit && ctx === canvas.getContext()) paint(ctx, presetEdit, view, guides)
  })
  return {
    cancel,
    zoomContent(e: WheelEvent, factor: number) {
      const { presetEdit, view } = useEditor.getState()
      if (presetEdit?.target !== 'image') return false
      if (drag || blocked()) return true
      const point = viewport(e)
      const box = activeBox(presetEdit, view)
      if (!box || !inside(box, point)) {
        commitWheel()
        return false
      }
      if (factor === 1) return true
      if (!wheel) finishFieldEdit()
      const s = useEditor.getState()
      const edit = s.presetEdit
      if (edit?.target !== 'image' || edit.windowId !== presetEdit.windowId || blocked())
        return true
      const anchor = local(edit.parent.preset, toProject(point, s.view))
      if (!wheel) {
        if (!s.beginPresetGesture()) return true
        wheel = { parent: edit.parent, anchor, factor: 1, delta: { x: 0, y: 0 } }
      }
      // The store replays each preview from the start. Compose the new zoom
      // about this event's pointer, keeping the first anchor as the origin.
      wheel.delta = {
        x: wheel.delta.x * factor + (wheel.anchor.x - anchor.x) * (factor - 1),
        y: wheel.delta.y * factor + (wheel.anchor.y - anchor.y) * (factor - 1),
      }
      wheel.factor *= factor
      window.clearTimeout(wheel.timer)
      wheel.timer = window.setTimeout(commitWheel, 200)
      const item = wheel.parent.preset.windows.find((w) => w.id === edit.windowId)
      const aligned =
        item && s.snap && !e.altKey
          ? snapZoom(
              item,
              wheel.anchor,
              wheel.factor,
              wheel.delta,
              s.view.zoom * wheel.parent.preset.scale,
              anchor,
            )
          : undefined
      guides = aligned?.guides ?? {}
      s.previewPresetGesture({
        kind: 'image',
        anchor: wheel.anchor,
        factor: aligned?.factor ?? wheel.factor,
        delta: aligned?.delta ?? wheel.delta,
      })
      canvas.requestRenderAll()
      return true
    },
    dispose() {
      abort.abort()
      unsubscribe()
      off()
      cancel()
    },
  }
}
