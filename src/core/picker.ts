import type { Editor } from '../model'

export const emptyPicker = { picked: null, hoverPixel: null, pickerError: null }

export function pickerCommands(
  get: () => Editor,
  set: (state: Partial<Editor>) => void,
): Pick<
  Editor,
  'picked' | 'hoverPixel' | 'pickerError' | 'previewPixel' | 'pickPixel' | 'applyPicked'
> {
  return {
    ...emptyPicker,
    previewPixel: (pixel, error) => {
      const { tool, hoverPixel, pickerError } = get()
      if (tool !== 'picker') return
      if (
        hoverPixel?.x === pixel?.x &&
        hoverPixel?.y === pixel?.y &&
        pickerError === (error ?? null)
      )
        return
      set({ hoverPixel: pixel, pickerError: error ?? null })
    },
    pickPixel: (pixel) => {
      if (get().tool === 'picker') set({ picked: pixel, hoverPixel: pixel, pickerError: null })
    },
    applyPicked: (target) => {
      const e = get()
      if (e.tool !== 'picker' || !e.picked?.alpha || !/^#[0-9a-f]{6}$/i.test(e.picked.hex)) return
      const color = e.picked.hex.toLowerCase()
      if (target === 'annotation' || target === 'marker') {
        if (target === 'annotation') e.configureAnnotation({ color })
        else e.configureMarker({ color })
        e.setTool(target === 'annotation' ? 'annotate' : 'marker')
        return
      }
      const layer = e.project.layers.find((l) => l.id === e.selectedId)
      if (e.selectedIds.length !== 1 || !layer || !layer.visible || layer.locked) return
      const { id, text, annotation, marker } = layer
      if (target === 'fill') {
        if (!annotation || (annotation.kind !== 'rect' && annotation.kind !== 'ellipse')) return
        if (annotation.fill?.toLowerCase() !== color) {
          e.patch(id, { annotation: { ...annotation, fill: color } })
          return
        }
      } else if (text) {
        if (text.color.toLowerCase() !== color) {
          e.setText(id, { ...text, color })
          return
        }
      } else if (annotation) {
        if (annotation.color.toLowerCase() !== color) {
          e.patch(id, { annotation: { ...annotation, color } })
          return
        }
      } else if (marker) {
        if (marker.color.toLowerCase() !== color) {
          e.patch(id, { marker: { ...marker, color } })
          return
        }
      } else return
      // A successful commit exits the picker. Only same-colour no-ops need an explicit exit.
      e.setTool('select')
    },
  }
}
