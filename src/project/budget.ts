import type { Layer, Project } from '../model'
import { checkProjectSize, MAX_MANIFEST_BYTES, type ProjectSize } from './archive'
import { measureManifest, type ProjectSnapshot } from './pack'
import { validateProject } from './schema'
import { hasLayerState } from './manifest'

// Immutable editor snapshots share unchanged layers. Keep only counts, never JSON or source files.
const projects = new WeakMap<Project, ProjectSize>()
const layers = new WeakMap<Layer, number>()
const encoder = new TextEncoder()

function jsonBytes(value: Layer | string) {
  return encoder.encode(JSON.stringify(value)).byteLength
}

/** Reject obviously impossible input before measuring glyphs. The final layer still needs checking. */
export function checkTextContent(content: string): void {
  // At most six JSON bytes per UTF-16 unit (e.g. \u0000), plus the two surrounding quotes.
  if (content.length * 6 + 2 < MAX_MANIFEST_BYTES) return
  if (content.length >= MAX_MANIFEST_BYTES || jsonBytes(content) >= MAX_MANIFEST_BYTES)
    throw Error('文字内容过长，清单条目大小超出 ZIP32 格式容量，请缩短文字')
}

function layerBytes(layer: Layer) {
  let bytes = layers.get(layer)
  if (bytes === undefined) {
    bytes = jsonBytes(layer)
    layers.set(layer, bytes)
  }
  return bytes
}

function editedSize(previous: Project, candidate: Project, base: ProjectSize) {
  if (
    previous.version !== candidate.version ||
    previous.width !== candidate.width ||
    previous.height !== candidate.height ||
    previous.layers.length !== candidate.layers.length
  )
    return

  const changed: number[] = []
  for (let i = 0; i < candidate.layers.length; i++) {
    const old = previous.layers[i]
    const next = candidate.layers[i]
    if (old === next) continue
    // Even an unchanged parent ID can hide entirely different files, flags or child IDs.
    if (old.preset || next.preset) return
    if (old.id !== next.id || old.assetId !== next.assetId) return
    // The first or last child flag also changes the top-level manifest marker.
    if (old.redactions !== next.redactions && hasLayerState(old) !== hasLayerState(next)) return
    changed.push(i)
  }

  // IDs are unique in the validated baseline. The array separators, file metadata, deduplicated
  // assets and ZIP directory are unchanged, so both sizes grow by the same net UTF-8 byte count.
  validateProject({ ...candidate, layers: changed.map((i) => candidate.layers[i]) })
  let delta = 0
  for (const i of changed) delta += layerBytes(candidate.layers[i]) - layerBytes(previous.layers[i])
  return { manifestBytes: base.manifestBytes + delta, archiveBytes: base.archiveBytes + delta }
}

/** Use the canonical bytes, even when a compact number in an old file expands on re-save. */
export function warmProject(snapshot: ProjectSnapshot) {
  const { size } = measureManifest(snapshot)
  projects.set(snapshot.project, size)
  return size
}

export function checkEdit(
  previous: Project,
  candidate: Project,
  capture: (project: Project) => ProjectSnapshot,
): void {
  const base = projects.get(previous)
  try {
    const size =
      (base && editedSize(previous, candidate, base)) ?? measureManifest(capture(candidate)).size
    checkProjectSize(size)
    projects.set(candidate, size)
  } catch (error) {
    // A rejected first slider sample leaves the same previous object in the store. Measure it
    // once so the following samples do not keep serializing all unrelated layers.
    if (!base && previous.layers.length === candidate.layers.length) {
      try {
        warmProject(capture(previous))
      } catch {
        // An unavailable old asset must not mask the candidate error or prevent a later deletion.
      }
    }
    throw error
  }
}
