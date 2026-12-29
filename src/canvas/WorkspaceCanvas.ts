import { ActiveSelection, Canvas, type FabricObject, type Point, type TPointerEvent } from 'fabric'
import type { Layer } from '../model'

type Target = FabricObject & { layer?: Layer }

/** Fabric 7 listens on document during a transform. A mouse and a pen can both be
 * primary, but only the pointer that began the gesture may move or finish it. */
export class WorkspaceCanvas extends Canvas {
  private owner?: number
  private restore?: () => void

  // Fabric normally tests only the control polygon. A preset can also paint a
  // fixed background outside that polygon, even as part of a multi-selection.
  override _checkTarget(obj: Target, point: Point) {
    if (obj.layer?.preset) return obj.visible && obj.evented && obj.containsPoint(point)
    if (super._checkTarget(obj, point)) return true
    return (
      obj instanceof ActiveSelection &&
      obj.visible &&
      obj.evented &&
      obj.getObjects().some((item: Target) => item.layer?.preset && item.containsPoint(point))
    )
  }

  guardGestures(restore: () => void) {
    this.restore = restore
    const controller = new AbortController()
    const capture = { capture: true, signal: controller.signal }
    const el = this.upperCanvasEl
    const off = this.on('mouse:down:before', ({ e }) => {
      if (e instanceof PointerEvent && e.button === 0) this.owner = e.pointerId
    })
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (this.owner === e.pointerId) this.cancelGesture()
        if (this.owner !== undefined || !e.isPrimary) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
      },
      capture,
    )
    const lost = (e: PointerEvent) => {
      if (this.owner === e.pointerId) this.cancelGesture()
    }
    // The release target may stop propagation before Fabric's document listener.
    // Completing here also removes that listener, so the gesture ends only once.
    window.addEventListener(
      'pointerup',
      (e) => {
        if (this.owner === e.pointerId) this._onMouseUp(e)
      },
      capture,
    )
    window.addEventListener('pointercancel', lost, capture)
    el.addEventListener('lostpointercapture', lost, capture)
    window.addEventListener('blur', () => this.cancelGesture(), { signal: controller.signal })
    return () => {
      off()
      controller.abort()
      this.restore = undefined
    }
  }

  cancelGesture() {
    if (this.owner === undefined) return
    const pointerId = this.owner
    this.owner = undefined
    // The engine rolls Fabric back under its sync guard. Let Fabric clear the
    // marquee and remove document listeners without dispatching a DOM event.
    this.restore?.()
    this.selection = false
    super._onMouseUp(new PointerEvent('pointerup', { pointerId, isPrimary: true }))
  }

  override _onMouseMove(e: TPointerEvent) {
    if (this.owner !== undefined && e instanceof PointerEvent) {
      if (e.pointerId !== this.owner) return
      // When buttons overlap the first release is a pointermove, not a pointerup.
      if (e.buttons !== 1) return this.cancelGesture()
    }
    super._onMouseMove(e)
  }

  override _onMouseUp(e: TPointerEvent) {
    if (this.owner !== undefined && e instanceof PointerEvent) {
      if (e.pointerId !== this.owner) return
      if (!e.isPrimary || e.button !== 0) return this.cancelGesture()
    }
    this.owner = undefined
    super._onMouseUp(e)
  }
}
