export type Mask =
  | 'rect'
  | 'rounded'
  | 'circle'
  | 'ellipse'
  | 'heart'
  | 'triangle'
  | 'pentagon'
  | 'hexagon'
  | 'star'
  | 'diamond'
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spaceX' | 'spaceY'
export interface Crop {
  x: number
  y: number
  width: number
  height: number
}
export interface RedactionOptions {
  effect: 'solid' | 'pixelate' | 'blur'
  color: string
  strength: number
  brushSize: number
}
export interface UV {
  x: number
  y: number
}
export type Region = { kind: 'rect'; rect: Crop } | { kind: 'brush'; points: UV[] }
export type Redaction = Region & RedactionOptions & { id: string }
export interface Privacy extends RedactionOptions {
  kind: Region['kind']
  activeId: string | null
}
export interface Layer {
  redactions?: Redaction[]
  locked?: boolean
  groupId?: string
  flipX?: boolean
  flipY?: boolean
  crop?: Crop
  mask?: Mask
  maskAngle?: number
  innerZoom?: number
  innerX?: number
  innerY?: number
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
export type Change = Partial<Omit<Layer, 'id' | 'assetId'>>
export interface Editor {
  privacy: Privacy | null
  beginPrivacy: () => void
  endPrivacy: () => void
  configurePrivacy: (changes: Partial<RedactionOptions & { kind: Region['kind'] }>) => void
  selectRedaction: (id: string | null) => void
  addRedaction: (region: Region) => void
  removeRedaction: (id: string) => void
  selectedIds: string[]
  selectMany: (ids: string[]) => void
  toggle: (id: string) => void
  patchMany: (updates: Record<string, Change>) => void
  group: () => void
  ungroup: () => void
  align: (mode: Align) => void
  moveTo: (id: string, targetId: string, above: boolean) => void
  snap: boolean
  setSnap: (value: boolean) => void
  cropDraft: Crop | null
  cropRatio: number | null
  beginCrop: () => void
  setCropRatio: (ratio: number | null) => void
  setCropDraft: (crop: Crop) => void
  applyCrop: () => void
  cancelCrop: () => void
  resetCrop: () => void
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
