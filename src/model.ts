export interface Layer {
  id: string
  assetId: string
  name: string
  /** Project pixels, centre origin. Clockwise degrees. */
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  visible: boolean
}
export interface Project {
  version: 1
  width: number
  height: number
  layers: Layer[] // bottom first
}
export interface View {
  zoom: number
  x: number
  y: number
}
export type Tool = 'select' | 'hand'
export interface Editor {
  project: Project
  selectedId: string | null
  view: View
  tool: Tool
  canUndo: boolean
  canRedo: boolean
  dirty: boolean
  select: (id: string | null) => void
  setTool: (tool: Tool) => void
  setView: (view: View) => void
  zoomTo: (value: number | 'fit') => void
  patch: (id: string, changes: Partial<Omit<Layer, 'id' | 'assetId'>>) => void
  resize: (width: number, height: number) => void
  reorder: (id: string, direction: 1 | -1) => void
  remove: (id: string) => void
  duplicate: (id: string) => void
  add: (layers: Layer[]) => void
  undo: () => void
  redo: () => void
  reset: () => void
}
export interface Asset {
  id: string
  file: File
  image: HTMLImageElement
}
export interface Actions {
  importImages: () => void
  exportPng: () => void
  newProject: () => void
  busy: string | null
}
