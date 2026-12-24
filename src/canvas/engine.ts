import { Canvas, FabricImage, config } from 'fabric'
import { getAsset } from '../assets'
import { useEditor, setViewportSize } from '../core/store'
import type { Editor, Layer } from '../model'
import { placement } from './coordinates'
import { attachNavigation } from './navigation'

const accent = '#7165f5'
function makeObject(layer: Layer) {
  return new FabricImage(getAsset(layer.assetId).image, {
    originX: 'center',
    originY: 'center',
    strokeWidth: 0,
    lockScalingFlip: true,
    lockSkewX: true,
    lockSkewY: true,
    borderColor: accent,
    cornerStrokeColor: accent,
    cornerColor: '#fff',
    transparentCorners: false,
    cornerSize: 9,
    cornerStyle: 'rect',
    objectCaching: false,
  })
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

export function mountWorkspace(host: HTMLDivElement) {
  const element = document.createElement('canvas')
  host.append(element)
  const canvas = new Canvas(element, {
    selection: false,
    selectionKey: null,
    altActionKey: null,
    enablePointerEvents: true,
    preserveObjectStacking: true,
    renderOnAddRemove: false,
  })
  const pattern = checkerboard()
  // The artboard is a preview only. Objects beyond its edge remain editable.
  canvas.on('before:render', ({ ctx }) => {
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
  const objects = new Map<string, FabricImage>()
  const ids = new WeakMap<FabricImage, string>()
  let syncing = false
  function reconcile(layers: Layer[]) {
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
      if (!obj) {
        obj = makeObject(layer)
        objects.set(layer.id, obj)
        ids.set(obj, layer.id)
        canvas.add(obj)
        order.push(obj)
      }
      obj.set({
        ...placement(layer, obj.width, obj.height),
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
  canvas.on('mouse:up', () => {
    transforming = false
  })
  function interrupt(event: KeyboardEvent) {
    if (!transforming || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
    sync(useEditor.getState())
  }
  window.addEventListener('keydown', interrupt, true)
  function sync(state: Editor, old?: Editor) {
    syncing = true
    try {
      const { project, view, selectedId } = state
      const interrupted =
        transforming && (project !== old?.project || selectedId !== old?.selectedId)
      if (interrupted) {
        transforming = false
        canvas.endCurrentTransform()
      }
      if (old?.view !== view)
        canvas.setViewportTransform([view.zoom, 0, 0, view.zoom, view.x, view.y])
      if (interrupted || old?.project !== project) reconcile(project.layers)
      const active = selectedId ? objects.get(selectedId) : undefined
      if (active?.visible) {
        if (canvas.getActiveObject() !== active) canvas.setActiveObject(active)
      } else if (canvas.getActiveObject()) canvas.discardActiveObject()
      canvas.requestRenderAll()
    } finally {
      syncing = false
    }
  }
  function selectionChanged() {
    if (syncing) return
    const active = canvas.getActiveObject()
    const id = active instanceof FabricImage ? ids.get(active) : null
    useEditor.getState().select(id ?? null)
  }
  canvas.on('selection:created', selectionChanged)
  canvas.on('selection:updated', selectionChanged)
  canvas.on('selection:cleared', selectionChanged)
  canvas.on('object:modified', ({ target }) => {
    transforming = false
    if (syncing || !(target instanceof FabricImage)) return
    const id = ids.get(target)
    if (id)
      useEditor.getState().patch(id, {
        x: target.left,
        y: target.top,
        width: target.width * target.scaleX,
        height: target.height * target.scaleY,
        rotation: target.angle,
      })
  })
  const detach = attachNavigation(canvas)
  const unsubscribe = useEditor.subscribe(sync)
  function resize() {
    const width = host.clientWidth,
      height = host.clientHeight
    if (!width || !height) return
    config.devicePixelRatio = window.devicePixelRatio
    canvas.setDimensions({ width, height })
    setViewportSize(width, height)
  }
  sync(useEditor.getState())
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  window.addEventListener('resize', resize)
  return () => {
    window.removeEventListener('keydown', interrupt, true)
    unsubscribe()
    detach()
    window.removeEventListener('resize', resize)
    observer.disconnect()
    syncing = true
    void canvas.dispose()
    element.remove()
  }
}
