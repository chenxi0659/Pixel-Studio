import { attachAnnotation } from './annotation'
import { MarkerBufferError, markerDiameter } from '../marker'
import { inkAxes } from './inkGesture'
import { ActiveSelection, FabricObject, config, util, type Point } from 'fabric'
import { WorkspaceCanvas } from './WorkspaceCanvas'
import { presetLayers } from '../core/presetEdit'
import { blockedGroupIds } from '../core/selection'
import { useEditor, setViewportSize } from '../core/store'
import type { Change, Editor, Layer } from '../model'
import { finishPreviewFrame } from '../assets/proxy'
import { drawLayer } from '../render'
import { attachPrivacy, finishFieldEdit } from './privacy'
import { attachRedactionControls } from './redactionControls'
import { attachPresetControls, hitPresetBackground, presetWindowAt } from './presetControls'
import { attachInnerMove } from './innerMove'
import { attachSnap } from './snap'
import { attachCrop } from './crop'
import { attachCanvasContext } from './contextMenu'
import { attachPicker } from './picker'
import { attachNavigation } from './navigation'
import { attachTextPlacement } from './textPlacement'
import { normalizeText, textLayout } from '../text'

const hideHandles = (tool?: Editor['tool']) => tool === 'picker' || tool === 'text'
const accent = '#7165f5'
const style = {
  originX: 'center' as const,
  originY: 'center' as const,
  strokeWidth: 0,
  lockScalingFlip: true,
  lockSkewX: true,
  lockSkewY: true,
  borderColor: accent,
  cornerStrokeColor: accent,
  cornerColor: '#fff',
  transparentCorners: false,
  cornerSize: 9,
  objectCaching: false,
}
class Picture extends FabricObject {
  constructor(
    public layer: Layer,
    private reportMissingLayer: () => void,
    private redrawProxy: () => void,
  ) {
    super(style)
  }
  override isOnScreen() {
    // A fixed preset background can remain on screen beyond all window handles.
    return (
      Boolean(
        (this.layer.preset && this.layer.preset.background.kind !== 'transparent') ||
        this.layer.decoration?.padding ||
        this.layer.decoration?.shadow,
      ) || super.isOnScreen()
    )
  }
  override containsPoint(point: Point) {
    return (
      super.containsPoint(point) ||
      (!!this.layer.preset && hitPresetBackground(this.layer.preset, point))
    )
  }
  private presetBoard() {
    // Keep the live Fabric transform, including an active selection, in doubles.
    // The centre changes as windows move; subtract it before scaling by the view.
    const [sx, , , sy, x, y] = this.calcTransformMatrix()
    const [zoomX, , , zoomY, left, top] = this.getViewportTransform()
    const dpr = this.getCanvasRetinaScaling()
    return {
      a: dpr * zoomX * sx,
      d: dpr * zoomY * sy,
      e: dpr * (left + zoomX * (x - sx * this.layer.x)),
      f: dpr * (top + zoomY * (y - sy * this.layer.y)),
    }
  }
  override _render(ctx: CanvasRenderingContext2D) {
    // Fabric restores its transform and alpha only if _render returns normally.
    // A lost marker buffer has not touched ctx yet. Retry with a fresh surface once.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const state = useEditor.getState()
        const preview =
          this.layer.assetId && state.tool !== 'picker' && !state.privacy && !state.cropDraft
        return drawLayer(
          ctx,
          this.layer,
          this.layer.preset ? this.presetBoard() : undefined,
          preview ? this.redrawProxy : undefined,
        )
      } catch (error) {
        if (this.layer.preset) break
        if (!(error instanceof MarkerBufferError)) throw error
      }
    }
    this.reportMissingLayer()
  }
}
function checkerboard() {
  const pattern = document.createElement('canvas')
  pattern.width = pattern.height = 16
  const ctx = pattern.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 16, 16)
  ctx.fillStyle = '#f3f4f6'
  ctx.fillRect(0, 0, 8, 8)
  ctx.fillRect(8, 8, 8, 8)
  return ctx.createPattern(pattern, 'repeat')!
}

export function mountWorkspace(host: HTMLDivElement, setMissingLayer: (missing: boolean) => void) {
  const element = document.createElement('canvas')
  host.append(element)
  const canvas = new WorkspaceCanvas(element, {
    selection: true,
    selectionColor: '#7165f520',
    selectionBorderColor: accent,
    selectionKey: null,
    altActionKey: null,
    enablePointerEvents: true,
    // The shell reads the hit from the same native contextmenu event on bubble.
    stopContextMenu: false,
    preserveObjectStacking: true,
    renderOnAddRemove: false,
  })
  const pattern = checkerboard()
  let missingLayer = false
  let warningVisible = false
  const reportMissingLayer = () => {
    missingLayer = true
  }
  canvas.on('after:render', ({ ctx }) => {
    if (ctx !== canvas.getContext()) return
    finishPreviewFrame()
    if (warningVisible === missingLayer) return
    warningVisible = missingLayer
    setMissingLayer(missingLayer)
  })
  // The artboard is a preview only. Objects beyond its edge remain editable.
  canvas.on('before:render', ({ ctx }) => {
    missingLayer = false
    const {
      project,
      view: { x, y, zoom },
    } = useEditor.getState()
    const w = project.width * zoom,
      h = project.height * zoom
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(128,128,144,0.48)'
    ctx.strokeRect(-0.5, -0.5, w + 1, h + 1)
    ctx.restore()
  })
  const objects = new Map<string, Picture>()
  const clearGuides = attachSnap(canvas)
  let syncing = false
  function redrawProxy() {
    if (!canvas.disposed && !canvas.destroyed) canvas.requestRenderAll()
  }
  function reconcile(layers: Layer[], reset?: Set<FabricObject>) {
    // Old V1 groups can contain a mix of locked, hidden and editable members.
    const blocked = blockedGroupIds(layers)
    const live = new Set(layers.map((l) => l.id))
    for (const [id, obj] of objects) {
      if (live.has(id)) continue
      canvas.remove(obj)
      objects.delete(id)
      obj.dispose()
    }
    const order = canvas.getObjects()
    layers.forEach((layer, index) => {
      let obj = objects.get(layer.id)
      const interactive =
        layer.visible && !layer.locked && (!layer.groupId || !blocked.has(layer.groupId))
      // Never reuse a live transform, even when the store rejected its edit.
      if (
        reset &&
        obj &&
        obj.layer === layer &&
        order[index] === obj &&
        !reset.has(obj) &&
        obj.selectable === interactive &&
        obj.visible === layer.visible
      )
        return
      if (!obj) {
        obj = new Picture(layer, reportMissingLayer, redrawProxy)
        objects.set(layer.id, obj)

        canvas.add(obj)
        order.push(obj)
      }
      obj.layer = layer
      // Lines have a stroke-dependent hit box, not an editable height.
      const kind = layer.annotation?.kind
      const axes =
        layer.ink && layer.annotation
          ? inkAxes(layer.width, layer.height, layer.annotation.strokeWidth)
          : { x: true, y: kind !== 'line' && kind !== 'arrow' }
      const corners = axes.x && axes.y
      const sides = !layer.marker && !layer.preset
      obj.setControlsVisibility({
        ml: axes.x && sides,
        mr: axes.x && sides,
        mt: axes.y && sides,
        mb: axes.y && sides,
        mtr: !layer.preset,
        tl: corners,
        tr: corners,
        bl: corners,
        br: corners,
      })
      obj.set({
        width: layer.width,
        height: layer.height,
        scaleX: 1,
        scaleY: 1,
        angle: layer.rotation,
        lockRotation: !!layer.preset,
        skewX: 0,
        skewY: 0,
        flipX: false,
        flipY: false,
        selectable: interactive,
        evented: interactive,
        left: layer.x,
        top: layer.y,
        visible: layer.visible,
        opacity: layer.opacity,
      })
      obj.setCoords()
      if (order[index] !== obj) {
        canvas.moveObjectTo(obj, index)
        order.splice(order.indexOf(obj), 1)
        order.splice(index, 0, obj)
      }
    })
  }
  // Fabric finalizes on deselection and emits object:modified even for Esc.
  // End the gesture under the sync guard, then restore the committed geometry.
  let transforming = false
  canvas.on('before:transform', () => {
    transforming = true
  })
  // Fabric finishes a pending marquee on document pointerup. Re-enable it only
  // on the next Fabric press, even if T is cancelled before this release.
  canvas.on('mouse:down:before', () => {
    canvas.selection = !useEditor.getState().presetEdit
  })
  // The centreline cannot have negative extent. Clamp while Fabric still knows
  // the opposite handle, otherwise the fixed end drifts when the drag ends.
  canvas.on('object:scaling', ({ target, transform }) => {
    let { scaleX, scaleY } = target
    if (target instanceof ActiveSelection) {
      // Every legal interval contains 1. Clamp the group as a whole so the
      // opposite corner and relative placement survive diameter limits.
      for (const item of target.getObjects()) {
        if (!(item instanceof Picture) || !item.layer.marker) continue
        const diameter = item.layer.width
        scaleX = scaleY = markerDiameter(diameter * scaleX) / diameter
      }
    } else if (!(target instanceof Picture)) return
    else if (target.layer.marker) {
      scaleX = scaleY = markerDiameter(target.width * scaleX) / target.width
    } else if (target.layer.ink && target.layer.annotation) {
      const diameter = target.layer.annotation.strokeWidth
      const minimum = (size: number) => Math.min(1, (diameter + 0.01) / size)
      scaleX = Math.max(scaleX, minimum(target.width))
      scaleY = Math.max(scaleY, minimum(target.height))
    } else return
    if (scaleX === target.scaleX && scaleY === target.scaleY) return
    const { originX, originY } = transform
    const anchor = target.getPositionByOrigin(originX, originY)
    target.set({ scaleX, scaleY })
    target.setPositionByOrigin(anchor, originX, originY)
  })
  canvas.on('mouse:up', () => {
    transforming = false
  })
  function interrupt(event: KeyboardEvent) {
    // A marquee has no before:transform event but can still change selection on release.
    if (event.key === 'Escape') return canvas.cancelGesture()
    if (!transforming || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
    sync(useEditor.getState())
  }
  window.addEventListener('keydown', interrupt, true)
  function sync(state: Editor, old?: Editor) {
    // Sampling updates the inspector only. Do not redraw every layer for
    // each hover sample when the project, camera and selection are unchanged.
    if (
      state.tool === 'picker' &&
      old?.tool === 'picker' &&
      state.project === old.project &&
      state.view === old.view &&
      state.selectedIds === old.selectedIds
    )
      return
    if (state.presetEdit && !old?.presetEdit) canvas.cancelGesture()
    syncing = true
    try {
      const { project, view, selectedIds, cropDraft, privacy, presetEdit } = state
      canvas.skipTargetFind = !!presetEdit
      // The old marquee must not replace the newly activated tool on mouseup.
      if (
        (presetEdit && !old?.presetEdit) ||
        (state.tool !== old?.tool && state.tool !== 'select' && state.tool !== 'hand')
      ) {
        canvas.selection = false
        canvas.renderTop()
      }
      const interrupted =
        transforming && (project !== old?.project || selectedIds !== old?.selectedIds)
      if (interrupted) {
        clearGuides()
        transforming = false
        canvas.endCurrentTransform()
      }
      if (old?.view !== view)
        canvas.setViewportTransform([view.zoom, 0, 0, view.zoom, view.x, view.y])
      const rebuild =
        !!old?.privacy !== !!privacy ||
        old?.presetEdit?.parent.id !== presetEdit?.parent.id ||
        old?.presetEdit?.reflow !== presetEdit?.reflow ||
        interrupted ||
        old?.project !== project ||
        !!old?.cropDraft !== !!cropDraft
      if (rebuild) {
        const reset =
          old?.view === view &&
          !interrupted &&
          !old.presetEdit &&
          !presetEdit &&
          !old.cropDraft &&
          !cropDraft &&
          !old.privacy &&
          !privacy
            ? new Set(canvas.getActiveObjects())
            : undefined
        canvas.discardActiveObject()
        reconcile(presetEdit ? presetLayers(project.layers, presetEdit) : project.layers, reset)
        if (cropDraft && state.selectedId) objects.get(state.selectedId)?.set('visible', false)
      } else if (presetEdit && old?.presetEdit?.parent !== presetEdit.parent) {
        // The temporary parent keeps its place in the stack for the entire
        // session. A drag must not rebuild thousands of unrelated pictures.
        const parent = presetEdit.parent
        const picture = objects.get(parent.id)!
        picture.layer = parent
        picture.set({ left: parent.x, top: parent.y, width: parent.width, height: parent.height })
        picture.setCoords()
      }
      const hidden = hideHandles(state.tool)
      if (rebuild || selectedIds !== old?.selectedIds || hidden !== hideHandles(old?.tool)) {
        const desired =
          cropDraft || privacy || hidden || presetEdit
            ? []
            : selectedIds
                .map((id) => objects.get(id))
                .filter((o): o is Picture => !!o?.visible && o.selectable)
        const active = new Set(canvas.getActiveObjects())
        if (desired.length !== active.size || !desired.every((o) => active.has(o))) {
          canvas.discardActiveObject()
          if (desired.length === 1) canvas.setActiveObject(desired[0])
          else if (desired.length > 1)
            canvas.setActiveObject(new ActiveSelection(desired, { ...style, canvas }))
        }
        const group = canvas.getActiveObject()
        if (group instanceof ActiveSelection) {
          const moveOnly = desired.some((obj) => obj.layer.preset)
          group.set({
            ...style,
            hasControls: !moveOnly,
            lockScalingX: moveOnly,
            lockScalingY: moveOnly,
            lockRotation: moveOnly,
          })
          group.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false })
          group.setCoords()
        }
        // Arbitrary group scaling would shear individually rotated layers.
        canvas.uniScaleKey =
          group instanceof ActiveSelection ||
          (group instanceof Picture && (group.layer.marker || group.layer.preset))
            ? null
            : 'shiftKey'
      }
      canvas.requestRenderAll()
    } finally {
      syncing = false
    }
  }
  function selectionChanged() {
    if (syncing || useEditor.getState().presetEdit) return
    const selected = canvas.getActiveObjects().filter((o): o is Picture => o instanceof Picture)
    useEditor.getState().selectMany(selected.map((o) => o.layer.id))
  }
  canvas.on('selection:created', selectionChanged)
  canvas.on('selection:updated', selectionChanged)
  canvas.on('selection:cleared', selectionChanged)
  canvas.on('object:modified', ({ target }) => {
    transforming = false
    if (syncing || useEditor.getState().presetEdit) return
    const items = target instanceof ActiveSelection ? target.getObjects() : [target]
    const moveOnly =
      target instanceof ActiveSelection && items.some((o) => o instanceof Picture && o.layer.preset)
    const changes: Record<string, Change> = Object.create(null)
    for (const obj of items) {
      if (!(obj instanceof Picture)) continue
      const {
        translateX: x,
        translateY: y,
        angle,
        scaleX,
        scaleY,
      } = util.qrDecompose(obj.calcTransformMatrix())
      if (moveOnly || obj.layer.preset) {
        changes[obj.layer.id] =
          moveOnly || scaleX === 1
            ? { x, y }
            : { x, y, width: obj.width * scaleX, height: obj.height * scaleX }
        continue
      }
      const sameAngle = Math.abs(Math.sin(((angle - obj.layer.rotation) * Math.PI) / 360)) < 1e-10
      if (obj.layer.text) {
        const sx = Math.abs(scaleX),
          sy = Math.abs(scaleY)
        if (Math.abs(sx - 1) > 1e-10 || Math.abs(sy - 1) > 1e-10) {
          // Scale the type with the box; text padding follows fontSize.
          const factor = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy
          const nextText = normalizeText({
            ...obj.layer.text,
            fontSize: obj.layer.text.fontSize * factor,
          })
          const size = textLayout(nextText)
          changes[obj.layer.id] = {
            x,
            y,
            width: size.width,
            height: size.height,
            rotation: sameAngle ? obj.layer.rotation : angle,
            text: nextText,
          }
          continue
        }
      }
      changes[obj.layer.id] = {
        x,
        y,
        width: Math.abs(scaleX - 1) < 1e-10 ? obj.width : obj.width * scaleX,
        height: Math.abs(scaleY - 1) < 1e-10 ? obj.height : obj.height * scaleY,
        rotation: sameAngle ? obj.layer.rotation : angle,
      }
    }
    // Wait until Fabric has left its finalize handler before dissolving the selection.
    queueMicrotask(() => {
      if (useEditor.getState().patchMany(changes)) return
      // A rejected edit publishes no state. Restore Fabric's geometry and hit boxes explicitly.
      clearGuides()
      sync(useEditor.getState())
    })
  })
  canvas.on('mouse:dblclick', ({ target, e }) => {
    const s = useEditor.getState()
    if (s.tool !== 'select' || s.presetEdit || s.cropDraft || s.privacy || navigation.active())
      return
    // Fabric's currentTarget is the canvas stack hit. ActiveSelection members
    // can be in selection order, even when preserveObjectStacking is enabled.
    const picture = target instanceof ActiveSelection ? canvas.findTarget(e).currentTarget : target
    if (!(picture instanceof Picture) || !picture.selectable) return
    const layer = picture.layer
    if (layer.preset) {
      const id = presetWindowAt(layer.preset, canvas.getScenePoint(e))
      if (s.editPreset(layer.id) && id) s.selectPresetWindow(id, 'window')
    } else if (layer.text) s.requestTextEdit(layer.id)
    else if (layer.redactions?.length) redactions.doubleClick(layer, canvas.getScenePoint(e))
  })
  const detachGestures = canvas.guardGestures(() => sync(useEditor.getState()))
  const detachContext = attachCanvasContext(
    canvas,
    objects,
    () => transforming || navigation.active(),
    (layer, scene, active) => redactions.contextHit(layer, scene, active),
  )
  const navigation = attachNavigation(
    canvas,
    () => {
      presets.cancel()
      picker.cancel()
      textPlacement.cancel()
      redactions.cancel()
    },
    (e, factor) => presets.zoomContent(e, factor),
  )
  const presets = attachPresetControls(canvas)
  const textPlacement = attachTextPlacement(canvas)
  const picker = attachPicker(canvas)
  const detachAnnotation = attachAnnotation(canvas)
  const detachCrop = attachCrop(canvas)
  const detachPrivacy = attachPrivacy(canvas)
  const redactions = attachRedactionControls(canvas, objects)
  const detachInner = attachInnerMove(canvas, () => {
    const active = canvas.getActiveObject()
    return active instanceof Picture && useEditor.getState().selectedIds.length === 1
      ? active
      : undefined
  })
  function choose(e: PointerEvent) {
    if (e.button !== 0) return
    // Settle inspector input before resolving the object and its control handles.
    finishFieldEdit()
    const state = useEditor.getState()
    const active = canvas.getActiveObject()
    const handle = active?.findControl(canvas.getViewportPoint(e), e.pointerType === 'touch')
    const toggle = e.shiftKey || e.ctrlKey || e.metaKey
    // Fabric checks controls before the object body. A grouped member's control is at the
    // member's bounds, so consuming this press avoids transforming around the wrong pivot.
    if (handle && active instanceof Picture && active.layer.groupId) {
      const { groupId, id } = active.layer
      if (state.project.layers.some((l) => l.groupId === groupId && l.id !== id)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        state.select(id)
        return
      }
    }
    const target = handle
      ? undefined
      : canvas.searchPossibleTargets(canvas.getObjects(), canvas.getScenePoint(e)).target
    if (
      !toggle &&
      !handle &&
      !e.altKey &&
      redactions.press(e, target instanceof Picture ? target.layer : undefined)
    )
      return
    if (toggle && target instanceof Picture) {
      e.preventDefault()
      e.stopImmediatePropagation()
      state.toggle(target.layer.id)
      return
    }
    // Fabric can drag an existing selection from the gap between its members even with
    // a modifier held. No selection event fires, so drop list-only targets before dragging.
    if (active && (!toggle || handle || canvas.findTarget(e).target === active)) {
      const visible = canvas.getActiveObjects().filter((o): o is Picture => o instanceof Picture)
      if (visible.length < state.selectedIds.length)
        state.selectMany(visible.map((o) => o.layer.id))
    }
    if (handle) return
    if (!(target instanceof Picture)) {
      // A list-only selection (hidden/locked group) has no Fabric selection: a blank press
      // won't emit selection:cleared. Don't leave an invisible Delete target behind.
      if (
        state.selectedId &&
        state.tool === 'select' &&
        !state.privacy &&
        !state.cropDraft &&
        !active &&
        !toggle
      )
        state.select(null)
      return
    }
    if (target.layer.groupId) {
      // Inline property editing deliberately narrows selection to one group member.
      // Any ordinary canvas press must restore the whole group before Fabric
      // starts a transform, otherwise dragging would split the group silently.
      const wholeGroupSelected = state.project.layers
        .filter((layer) => layer.groupId === target.layer.groupId)
        .every((layer) => state.selectedIds.includes(layer.id))
      if (!wholeGroupSelected && !(canvas.findTarget(e).target instanceof ActiveSelection)) {
        state.select(target.layer.id)
      }
    }
  }
  canvas.upperCanvasEl.addEventListener('pointerdown', choose, true)
  const unsubscribe = useEditor.subscribe(sync)
  let resolution: MediaQueryList | undefined
  let appliedRatio = 0
  function checkResolution() {
    if (window.devicePixelRatio !== appliedRatio) resize()
  }
  function resize() {
    const width = host.clientWidth,
      height = host.clientHeight
    if (!width || !height) return
    const ratio = window.devicePixelRatio
    const sizeChanged = !appliedRatio || width !== canvas.width || height !== canvas.height
    if (ratio !== appliedRatio) {
      // Moving between monitors can leave the CSS viewport unchanged. Track the
      // current resolution and refresh Fabric's cached DPR before resizing.
      resolution?.removeEventListener('change', checkResolution)
      resolution = window.matchMedia(`(resolution: ${ratio}dppx)`)
      resolution.addEventListener('change', checkResolution)
      appliedRatio = config.devicePixelRatio = ratio
    } else if (!sizeChanged) return
    canvas.setDimensions({ width, height })
    if (sizeChanged) setViewportSize(width, height)
  }
  sync(useEditor.getState())
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  window.addEventListener('resize', resize)
  window.addEventListener('focus', checkResolution)
  host.addEventListener('pointerdown', checkResolution, true)
  return () => {
    window.removeEventListener('keydown', interrupt, true)
    unsubscribe()
    canvas.upperCanvasEl.removeEventListener('pointerdown', choose, true)
    textPlacement.dispose()
    picker.dispose()
    presets.dispose()
    detachAnnotation()
    detachPrivacy()
    redactions.dispose()
    detachInner()
    detachCrop()
    navigation.dispose()
    detachGestures()
    detachContext()
    window.removeEventListener('resize', resize)
    window.removeEventListener('focus', checkResolution)
    host.removeEventListener('pointerdown', checkResolution, true)
    resolution?.removeEventListener('change', checkResolution)
    observer.disconnect()
    syncing = true
    void canvas.dispose()
    element.remove()
  }
}
