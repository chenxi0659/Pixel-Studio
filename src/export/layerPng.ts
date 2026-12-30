import type { Project } from '../model'
import { renderImage } from './image'
import { exportSelection, hiddenCoverError } from './selection'

/** Freeze the output stack and check the entire batch before asking for a destination.
 * Rendering stays lazy so only one output canvas and PNG need to be live at a time. */
export function layerPngs(
  project: Project,
  ids: readonly string[],
  mode: 'merged' | 'separate',
  windowId?: string,
) {
  if (ids.some((id) => id.startsWith('redaction:')))
    throw new Error('无法单独导出打码层，请选中来源图片')

  if (windowId !== undefined) {
    const parent = ids.length === 1 && project.layers.find((layer) => layer.id === ids[0])
    const pane = parent && parent.preset?.windows.find((w) => w.id === windowId)
    if (!parent || !parent.preset || !pane) throw new Error('找不到要导出的预设子图片')
    // Keep the original parent transform, opacity and clip. Rendering the raw
    // picture alone would reveal pixels outside the selected window.
    project = {
      ...project,
      layers: [
        {
          ...parent,
          name: pane.image.name,
          preset: { ...parent.preset, background: { kind: 'transparent' }, windows: [pane] },
        },
      ],
    }
  }

  const selected = exportSelection(project, ids)
  if (!selected) throw new Error('画板内没有可导出的选中对象')
  const blocked = hiddenCoverError(selected.layers)
  if (blocked) throw new Error(blocked)

  function output({ layers, region }: NonNullable<ReturnType<typeof exportSelection>>) {
    const { width, height } = region
    return {
      name: layers.length === 1 ? layers[0].name : '合并图层',
      render: () => renderImage({ ...project, layers }, { region, width, height }),
    }
  }

  if (mode === 'merged' || selected.layers.length === 1) return [output(selected)]
  // Each member already intersected the board. Bound the second pass to one
  // layer per file instead of scanning the entire project for each ID.
  return selected.layers.map((layer) =>
    output(exportSelection({ ...project, layers: [layer] }, [layer.id])!),
  )
}
