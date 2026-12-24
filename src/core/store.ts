import { create } from 'zustand'
import type { Editor, Project, View } from '../model'

const blank = (): Project => ({ version: 1, width: 1920, height: 1080, layers: [] })
type Snapshot = Pick<Editor, 'project' | 'selectedId'>
const before: Snapshot[] = [],
  after: Snapshot[] = []
let initial = blank()
let size = { width: 0, height: 0 }
const snapshot = ({ project, selectedId }: Editor) => ({ project, selectedId })
const clamp = (n: number) => Math.min(16, Math.max(0.02, n))
function viewport(project: Project, view: View, value: number | 'fit'): View {
  const { width: w, height: h } = size
  if (value === 'fit') {
    const zoom = clamp(
      Math.min(
        Math.max(w - 112, w * 0.7) / project.width,
        Math.max(h - 112, h * 0.7) / project.height,
        1,
      ),
    )
    return { zoom, x: (w - project.width * zoom) / 2, y: (h - project.height * zoom) / 2 }
  }
  const zoom = clamp(value)
  return {
    zoom,
    x: w / 2 - ((w / 2 - view.x) * zoom) / view.zoom,
    y: h / 2 - ((h / 2 - view.y) * zoom) / view.zoom,
  }
}

export function setViewportSize(width: number, height: number) {
  if (width <= 0 || height <= 0) return
  const old = size
  size = { width, height }
  const { view, zoomTo, setView } = useEditor.getState()
  if (!old.width) zoomTo('fit')
  else
    setView({ ...view, x: view.x + (width - old.width) / 2, y: view.y + (height - old.height) / 2 })
}
export function checkSize(w: number, h: number) {
  if (![w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 8192) || w * h > 33554432)
    throw new Error('宽高须为 1–8192 的整数，画布最多 33554432 像素')
}
export function retainedIds() {
  const ids = new Set<string>()
  for (const { project } of [...before, ...after, useEditor.getState()])
    for (const layer of project.layers) ids.add(layer.assetId)
  return ids
}
export const useEditor = create<Editor>((set, get) => {
  function restore({ project, selectedId }: Snapshot) {
    set({
      project,
      selectedId,
      dirty: project !== initial,
      canUndo: before.length > 0,
      canRedo: after.length > 0,
    })
  }
  function commit(project: Project, selectedId = get().selectedId) {
    before.push(snapshot(get()))
    if (before.length > 80) before.shift()
    after.length = 0
    restore({ project, selectedId })
  }
  function step(source: Snapshot[], dest: Snapshot[]) {
    const next = source.pop()
    if (!next) return
    const { width, height } = get().project
    dest.push(snapshot(get()))
    restore(next)
    if (next.project.width !== width || next.project.height !== height) get().zoomTo('fit')
  }
  return {
    project: initial,
    selectedId: null,
    view: { x: 0, y: 0, zoom: 1 },
    tool: 'select',
    dirty: false,
    canUndo: false,
    canRedo: false,
    select: (id) => set({ selectedId: get().project.layers.some((l) => l.id === id) ? id : null }),
    setTool: (tool) => set({ tool }),
    setView: (view) => set({ view }),
    zoomTo: (value) => set({ view: viewport(get().project, get().view, value) }),
    patch: (id, changes) => {
      const { project } = get()
      const layers = [...project.layers],
        i = layers.findIndex((l) => l.id === id)
      if (i < 0) return
      const old = layers[i],
        next = { ...old, ...changes }
      if (
        ![next.x, next.y, next.width, next.height, next.rotation, next.opacity].every(
          Number.isFinite,
        ) ||
        next.width <= 0 ||
        next.height <= 0 ||
        next.opacity < 0 ||
        next.opacity > 1
      )
        return
      if ((Object.keys(changes) as (keyof typeof changes)[]).every((k) => old[k] === next[k]))
        return
      layers[i] = next
      commit({ ...project, layers })
    },
    add: (items) => {
      if (!items.length) return
      const { project } = get()
      commit({ ...project, layers: [...project.layers, ...items] }, items[items.length - 1].id)
    },
    remove: (id) => {
      const { project, selectedId } = get()
      const layers = project.layers.filter((l) => l.id !== id)
      if (layers.length !== project.layers.length)
        commit({ ...project, layers }, selectedId === id ? null : selectedId)
    },
    duplicate: (id) => {
      const item = get().project.layers.find((l) => l.id === id)
      if (item)
        get().add([
          {
            ...item,
            id: crypto.randomUUID(),
            name: item.name + ' 副本',
            x: item.x + 24,
            y: item.y + 24,
          },
        ])
    },
    reorder: (id, direction) => {
      const { project } = get(),
        layers = [...project.layers],
        i = layers.findIndex((l) => l.id === id),
        j = i + direction
      if (i < 0 || !layers[j]) return
      ;[layers[i], layers[j]] = [layers[j], layers[i]]
      commit({ ...project, layers })
    },
    resize: (width, height) => {
      checkSize(width, height)
      const { project } = get()
      if (width === project.width && height === project.height) return
      commit({ ...project, width, height })
      get().zoomTo('fit')
    },
    undo: () => step(before, after),
    redo: () => step(after, before),
    reset: () => {
      before.length = after.length = 0
      initial = blank()
      set({
        project: initial,
        canUndo: false,
        canRedo: false,
        dirty: false,
        tool: 'select',
        selectedId: null,
        view: viewport(initial, get().view, 'fit'),
      })
    },
  }
})
