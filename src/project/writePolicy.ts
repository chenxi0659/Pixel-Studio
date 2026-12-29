import type { Project } from '../model'
import { ProjectConflictError } from '../native/project'
import { usesLegacyManifest } from './index'
import { CURRENT_FORMAT_VERSION, LEGACY_FORMAT_VERSION, PRESET_FORMAT_VERSION } from './manifest'

// The grant belongs to the archive on disk, outside undo/redo history. A recovered
// draft can have the same name as a file, but never carries its grant.
export type ProjectFile =
  | { name: string | null; token?: undefined; formatVersion?: undefined; conflicted?: boolean }
  | { name: string; token?: string; formatVersion: Project['version']; conflicted?: false }

/** Match prepareManifest: only the original, oversized compact snapshot writes V1. */
export function archiveVersion(project: Project) {
  if (usesLegacyManifest(project)) return LEGACY_FORMAT_VERSION
  return project.version === LEGACY_FORMAT_VERSION ? CURRENT_FORMAT_VERSION : project.version
}

export function autosaveToken(file: ProjectFile, project: Project) {
  if (!file.token || file.formatVersion === LEGACY_FORMAT_VERSION) return
  if (file.formatVersion === archiveVersion(project)) return file.token
}

export function saveToken(file: ProjectFile, version: Project['version'], asNew: boolean) {
  if (asNew) return
  if (file.conflicted) throw new ProjectConflictError()
  // Keep manual V1/V2 conversion. Crossing the preset boundary requires a new dialog.
  const presetFile = file.formatVersion === PRESET_FORMAT_VERSION
  if (presetFile === (version === PRESET_FORMAT_VERSION)) return file.token
}
