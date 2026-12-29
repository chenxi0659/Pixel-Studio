import type { Canvas, FabricObject, Point } from 'fabric'
import { canvasContextTargets } from '../core/layerContext'
import { resolveRedaction } from '../core/references'
import { useEditor } from '../core/store'
import type { Layer, RedactionLayer } from '../model'
import { finishFieldEdit } from './privacy'

type Pictures = ReadonlyMap<string, Pick<FabricObject, 'containsPoint' | 'selectable'>>
type PickChild = (
  source: Layer,
  scene: Point,
  active?: RedactionLayer,
) => RedactionLayer | undefined

export function contextTarget(
  layers: readonly Layer[],
  ids: readonly string[],
  scene: Point,
  pictures: Pictures,
  pickChild: PickChild,
) {
  // findTarget includes selection gaps and handles. searchPossibleTargets skips
  // locked objects, which would expose destructive commands for the layer below.
  for (let i = layers.length - 1; i >= 0; --i) {
    const layer = layers[i]
    const picture = pictures.get(layer.id)
    if (!layer.visible || !layer.opacity || !picture?.containsPoint(scene)) continue
    if (!picture.selectable) return
    if (!layer.redactions?.length || (ids.length > 1 && ids.includes(layer.id))) return layer.id

    const active = ids.length === 1 ? resolveRedaction(layers, ids[0]) : undefined
    // A group is one target until its image or a child is explicitly selected.
    if (layer.groupId && active?.source !== layer && !(ids.length === 1 && ids[0] === layer.id))
      return layer.id
    return pickChild(layer, scene, active)?.id ?? layer.id
  }
}

export function attachCanvasContext(
  canvas: Pick<Canvas, 'upperCanvasEl' | 'getScenePoint'>,
  pictures: Pictures,
  busy: () => boolean,
  pickChild: PickChild,
) {
  const el = canvas.upperCanvasEl
  const abort = new AbortController()
  const capture = { capture: true, signal: abort.signal }
  const pointers = new Set<number>()

  // Register before navigation and all other tools. A right press must not
  // start a pan, cancel a placement, or let Fabric begin tracking the pointer.
  el.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 2) {
        pointers.add(e.pointerId)
        return
      }
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    capture,
  )
  // Fabric marquees can end outside the canvas. Track other pointers too,
  // since contextmenu.buttons describes only the pointer requesting the menu.
  const release = (e: PointerEvent) => pointers.delete(e.pointerId)
  window.addEventListener('pointerup', release, capture)
  window.addEventListener('pointercancel', release, capture)
  el.addEventListener('lostpointercapture', release, capture)
  window.addEventListener('blur', () => pointers.clear(), { signal: abort.signal })

  function blocked() {
    const s = useEditor.getState()
    return (
      pointers.size ||
      busy() ||
      s.tool !== 'select' ||
      s.cropDraft ||
      s.privacy ||
      s.redactionGesture ||
      el.closest('[inert]') ||
      document.querySelector('[role=dialog],[role=alertdialog],[role=menu]')
    )
  }
  el.addEventListener(
    'contextmenu',
    (e) => {
      e.preventDefault()
      if ((e.buttons & ~2) !== 0 || blocked()) return
      finishFieldEdit()
      if (blocked()) return
      const { project, selectedIds } = useEditor.getState()
      const scene = canvas.getScenePoint(e)
      const id = contextTarget(project.layers, selectedIds, scene, pictures, pickChild)
      if (id) canvasContextTargets.set(e, id)
    },
    capture,
  )
  return () => abort.abort()
}
