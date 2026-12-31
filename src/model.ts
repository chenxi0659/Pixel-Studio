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
export interface CollageOptions {
  mode: 'horizontal' | 'vertical' | 'grid' | 'nine' | 'heart' | 'star' | 'glyph' | 'custom'
  /** Transient layout inputs. The document only stores the arranged photos. */
  glyph?: string
  vertices?: readonly { x: number; y: number }[]
  size: number
  gap: number
  margin: number
  fitBoard: boolean
  unifyDecoration: boolean
}
/** One layout command. Only the resulting ordinary layers are saved. */
export interface ArtLayoutOptions {
  mode: 'stack' | 'focus'
  tilt: number // Maximum angle in degrees, 0–45
  spread: number // 0–100 percent
  overlap?: number // 0–100; omitted values retain the original layout
  variation?: number // 0–100, relative size variation
  seed: number // Unsigned 32-bit integer
}
export type ArtFrame = 'instant' | 'film' | 'torn'
/** Reusable visual rules, independent of source images and the seed of a single application. */
export interface ArtRecipe extends Omit<ArtLayoutOptions, 'seed'> {
  overlap: number
  variation: number
  frame: ArtFrame
  color: string
  shadow: boolean
  tape: boolean
}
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
export type TextAlign = 'left' | 'center' | 'right'
/** Style and contents of a native, re-editable text layer. */
export interface TextData {
  content: string
  fontFamily: string
  fontWeight?: number
  fontSize: number
  color: string
  bold: boolean
  italic: boolean
  underline: boolean
  align: TextAlign
  lineHeight: number
  background: string | null
  stroke: string | null
  strokeWidth: number
  shadow: string | null
  shadowBlur: number
  shadowX: number
  shadowY: number
}
export interface UV {
  x: number
  y: number
}
export type Region = { kind: 'rect'; rect: Crop } | { kind: 'brush'; points: UV[] }
/** Compact child record. Local IDs are unique within one image, including in V1. */
export type Redaction = Region &
  RedactionOptions & {
    id: string
    layerState?: { hidden?: true; locked?: true }
  }
/** Resolved document node. Source and identity are derived, never duplicated in a project. */
export interface RedactionLayer {
  kind: 'redaction'
  id: string
  sourceId: string
  source: Layer & { assetId: string }
  value: Redaction
  index: number
  visible: boolean
  locked: boolean
}
export type RedactionChange = Partial<RedactionOptions & { visible: boolean; locked: boolean }> & {
  region?: Region
}
export interface Privacy extends RedactionOptions {
  kind: Region['kind']
  activeId: string | null
}
export interface Annotation {
  kind: 'arrow' | 'line' | 'rect' | 'ellipse' | 'pen' | 'highlighter'
  color: string
  strokeWidth: number
  fill: string | null
}
export interface Marker {
  number: number
  color: string
}
export interface MarkerStyle {
  diameter: number
  color: string
}
export interface Adjustments {
  brightness: number
  contrast: number
  saturation: number
  /** Hundredths of an exposure stop. */
  exposure: number
  temperature: number
  monochrome: boolean
  sharpness: number
  /** Whole-image blur radius in source pixels. */
  blur: number
}
export interface ImageDecoration {
  artFrame?: ArtFrame
  tape?: true
  radius: number
  borderWidth: number
  borderColor: string
  padding: number
  background: 'none' | 'solid' | 'gradient'
  backgroundColor: string
  gradientColor: string
  gradientAngle: number
  shadow: boolean
  shadowColor: string
  shadowOpacity: number
  shadowX: number
  shadowY: number
  shadowBlur: number
}
export interface Layer {
  /** Exclusive V3 payload. Top-level bounds mirror the projected window union. */
  preset?: PresetMask
  decoration?: Partial<ImageDecoration>
  adjustments?: Partial<Adjustments>
  marker?: Marker
  /** Immutable centreline samples normalized within the stroke's unpadded local bounds. */
  ink?: readonly UV[]
  annotation?: Annotation
  /** Present on text layers instead of an image asset. */
  text?: TextData
  /** Ordered child layers, encoded relative to this source image (bottom first). */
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
  assetId?: string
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
/** Axis-aligned edges in parent-local pixels, independent of the picture's UV crop. */
export interface PresetFrame {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}
export interface PresetSlot {
  readonly id: string
  readonly frame: PresetFrame
}
export type PresetHandle = 'move' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export interface PresetWindow extends PresetSlot {
  /** The picture centre and dimensions are in the same local space as the frame. */
  readonly image: Layer & { assetId: string }
}
/** Local geometry shared by transient previews and V3 masks. */
export interface PresetDraft {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly backgroundFrame: PresetFrame
  readonly windows: readonly PresetWindow[]
}
export type PresetBackground =
  | { readonly kind: 'transparent' }
  | { readonly kind: 'solid'; readonly color: string }
  | { readonly kind: 'image'; readonly image: PresetWindow['image'] }
export interface PresetMask extends PresetDraft {
  readonly background: PresetBackground
}
export type PresetParent = Layer & { preset: PresetMask }
export interface PresetCountChange {
  removeWindowIds: readonly string[]
  addLayerIds: readonly string[]
}
export type PresetPictureChange =
  { kind: 'replace'; sourceLayerId: string } | { kind: 'swap' | 'reuse'; sourceWindowId: string }
/** Only the parent is selected in the document. This session never enters a snapshot. */
export interface PresetEdit {
  mode: 'create' | 'edit'
  parent: PresetParent
  windowId: string
  target: 'window' | 'image'
  /** Reflow shares the create preview's guards, but replaces an existing parent in place. */
  reflow?: { previous: PresetEdit; consumedIds: readonly string[]; released: Layer[] }
}
export type PresetMotion =
  | { kind: 'window'; handle: PresetHandle; delta: UV }
  | { kind: 'image'; anchor: UV; factor: number; delta?: UV }
export type PresetChange =
  | PresetMotion
  | { kind: 'unlockBackground'; target: 'image' | 'redactions' }
  | {
      kind: 'background'
      value: 'transparent' | 'solid' | 'image'
      color?: string
      sourceId?: string
    }
  | {
      kind: 'picture'
      opacity?: number
      adjustments?: Partial<Adjustments>
      flipX?: boolean
      flipY?: boolean
    }
  | { kind: 'fit' }
  | { kind: 'layout'; slots: readonly PresetSlot[] }
export interface Project {
  /** Document schema version. V1 is accepted only while reading legacy data. */
  version: 1 | 2 | 3
  width: number
  height: number
  layers: Layer[] // bottom first
}
export type ProjectV1 = Project & { version: 1 }
export type ProjectV2 = Project & { version: 2 }
export type ProjectV3 = Project & { version: 3 }
export interface View {
  zoom: number
  x: number
  y: number
}
export type Tool = 'select' | 'hand' | 'text' | 'annotate' | 'marker' | 'picker'
export interface PixelSample {
  x: number
  y: number
  hex: string
  alpha: number
}
export type ColorTarget = 'selected' | 'fill' | 'annotation' | 'marker'
export type Change = Partial<Omit<Layer, 'id' | 'assetId' | 'redactions' | 'preset'>>
export interface Editor {
  presetEdit: PresetEdit | null
  presetGesture: PresetParent | null
  beginPreset: (slots: readonly PresetSlot[]) => boolean
  beginPresetReflow: (change: PresetCountChange, slots: readonly PresetSlot[]) => boolean
  changePresetPicture: (change: PresetPictureChange) => boolean
  editPreset: (parentId: string, imageWindowId?: string) => boolean
  selectPresetWindow: (id: string, target: PresetEdit['target']) => void
  updatePreset: (change: PresetChange) => boolean
  showPresetRedactions: (all?: boolean) => boolean
  unlockPresetBackground: (id: string, target: 'image' | 'redactions') => boolean
  beginPresetGesture: () => boolean
  previewPresetGesture: (motion: PresetMotion) => void
  finishPresetGesture: (cancel?: boolean) => void
  applyPreset: () => boolean
  exitPreset: () => void
  setAdjustments: (id: string, changes: Partial<Adjustments>) => void
  previewAdjustments: (id: string, changes: Partial<Adjustments>) => void
  finishAdjustments: (cancel?: boolean) => void
  resetAdjustments: (id: string) => void
  previewDecoration: (id: string, changes: Partial<ImageDecoration>) => void
  finishDecoration: (cancel?: boolean) => void
  setDecoration: (id: string, changes: Partial<ImageDecoration>) => void
  resetDecoration: (id: string) => void
  picked: PixelSample | null
  hoverPixel: PixelSample | null
  pickerError: string | null
  previewPixel: (pixel: PixelSample | null, error?: string) => void
  pickPixel: (pixel: PixelSample) => void
  applyPicked: (target: ColorTarget) => void
  markerStyle: MarkerStyle
  configureMarker: (changes: Partial<MarkerStyle>) => void
  placeMarker: (point: UV) => void
  annotationStyle: Annotation
  configureAnnotation: (style: Partial<Annotation>) => void
  addAnnotation: (layer: Layer) => void
  privacy: Privacy | null
  /** The canvas is showing an uncommitted drawing or transform. Never serialized. */
  redactionGesture: boolean
  setRedactionGesture: (active: boolean) => void
  beginPrivacy: () => void
  endPrivacy: () => void
  configurePrivacy: (changes: Partial<RedactionOptions & { kind: Region['kind'] }>) => void
  selectRedaction: (id: string | null) => void
  addRedaction: (region: Region) => void
  removeRedaction: (id: string) => void
  patchRedaction: (id: string, changes: RedactionChange) => boolean
  pasteRedaction: (sourceId: string, item: Redaction) => boolean
  selectedIds: string[]
  selectMany: (ids: string[]) => void
  /** Narrow the inspector to a member without changing structural command scope. */
  editGroupMember: (id: string) => void
  toggle: (id: string) => void
  /** True only if a new document was committed. Canvas previews must revert otherwise. */
  patchMany: (updates: Record<string, Change>) => boolean
  group: () => void
  ungroup: () => void
  align: (mode: Align) => void
  applyCollage: (options: CollageOptions) => void
  rearrangeArt: (options: ArtLayoutOptions) => boolean
  applyArtStyle: (recipe: ArtRecipe, seed: number) => boolean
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
  /** Changes only on new/open/recovery, including reopening the same layer IDs. */
  documentEpoch: number
  selectedId: string | null
  view: View
  tool: Tool
  canUndo: boolean
  canRedo: boolean
  dirty: boolean
  loadProject: (project: Project, source?: 'file' | 'draft') => void
  markSaved: (project: Project) => void
  invalidateSavepoint: () => void
  select: (id: string | null) => void
  textFocus: { id: string; seq: number } | null
  addText: (point: UV) => string | null
  setText: (id: string, text: TextData) => boolean
  beginTextEdit: (id: string) => void
  updateTextDraft: (id: string, text: TextData) => boolean
  endTextEdit: () => void
  requestTextEdit: (id: string) => void
  consumeTextFocus: (seq: number) => void
  setTool: (tool: Tool) => void
  setView: (view: View) => void
  zoomTo: (value: number | 'fit') => void
  patch: (id: string, changes: Change) => boolean
  resize: (width: number, height: number) => void
  reorder: (id: string, direction: 1 | -1) => void
  /** Cut writes and pins its clipboard snapshot only once removal has passed validation. */
  remove: (id: string, prepareCut?: () => boolean) => boolean
  duplicate: (id: string) => void
  /** A paste selects the full batch; import selects the last layer or group. */
  add: (layers: Layer[], mode?: 'paste') => boolean
  undo: () => void
  redo: () => void
  reset: () => void
}
export interface Asset {
  id: string
  file: File
  image: HTMLImageElement
}
export type AutosaveMode = 'off' | 'draft' | 'both'
export type DraftStatus =
  | { kind: 'idle' | 'pending' | 'saving' | 'writing' }
  | { kind: 'project'; savedAt: number }
  | { kind: 'saved'; savedAt: number }
  | { kind: 'error'; message: string; paused?: true }

/** Integer board pixels from the top left. Independent of image-local, normalized Crop. */
export interface ExportRegion {
  x: number
  y: number
  width: number
  height: number
}
export type ExportFit = 'stretch' | 'contain' | 'cover'
export type ExportFormat = 'png' | 'jpeg' | 'webp'
export interface ExportOptions {
  width: number
  height: number
  format?: ExportFormat
  /** Integer percentage for JPEG and WebP. PNG ignores this field. */
  quality?: number
  region?: ExportRegion
  /** Limit drawing to selected, visible members in the document's original stacking order. */
  selectedIds?: readonly string[]
  fit?: ExportFit
}

export interface Actions {
  autosaveMode: AutosaveMode
  setAutosaveMode: (mode: AutosaveMode) => void
  projectWritable: boolean
  projectConflict: boolean
  dismissNotice: () => void
  importImages: () => void
  /** Returns an error to display within the modal, or null after one successful insertion. */
  insertMaterial: (id: string) => Promise<string | null>
  exportLayers: (ids: readonly string[], mode: 'merged' | 'separate', windowId?: string) => void
  exportPng: () => void
  /** False on cancellation or failure so the dialog can retain settings for a retry. */
  exportImage: (options: ExportOptions) => Promise<boolean>
  copyImage: (options: ExportOptions) => Promise<boolean>
  newProject: () => void
  openProject: () => void
  saveProject: () => void
  saveProjectAs: () => void
  projectName: string | null
  busy: string | null
}
