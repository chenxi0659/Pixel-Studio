import { ensureProjectFonts } from '../fonts'
import type { Project } from '../model'
import { collectAssetIds } from '../core/references'
import { getAsset, prepareProjectAssets } from '../assets'
import { checkProjectSize, decodeArchive, exceedsProjectSize } from './archive'
import { checkEdit, warmProject } from './budget'
import { parseManifest, LEGACY_FORMAT_VERSION } from './manifest'
import { packProject, type ProjectSnapshot } from './pack'
import { MAX_LAYERS } from './schema'

export { checkTextContent } from './budget'

// Only a legacy document that would grow past a limit needs its original JSON.
// Keep it outside the document, with exactly the lifetime of that immutable history entry.
const compactManifests = new WeakMap<Project, Uint8Array>()

export function usesLegacyManifest(project: Project) {
  return compactManifests.has(project)
}

export function captureProject(project: Project): ProjectSnapshot {
  const manifest = compactManifests.get(project)
  return {
    project,
    ...(manifest && { original: { project, manifest: Uint8Array.from(manifest) } }),
    files: Array.from(collectAssetIds(project.layers), (id) => ({ id, file: getAsset(id).file })),
  }
}

export function checkLayerCount(count: number) {
  if (count > MAX_LAYERS)
    throw Error(`每个项目最多 ${MAX_LAYERS.toLocaleString('en-US')} 个图层，请先删除不需要的图层`)
}

/** Check before publishing a new document, including live edits visible to autosave. */
export function checkProjectEdit(previous: Project, candidate: Project): void {
  checkLayerCount(candidate.layers.length)
  checkEdit(previous, candidate, captureProject)
}

export async function encodeProject(project: Project) {
  return packProject(captureProject(project))
}

export async function prepareProject(bytes: Uint8Array, target: 'archive' | 'editor' = 'archive') {
  // The target is retained for callers from the V2 open/recovery path. Both paths
  // now validate V3 identically; write eligibility is decided after parsing.
  void target
  const entries = decodeArchive(bytes)
  const json = entries.get('project.json')
  if (!json) throw Error('项目文件缺少清单')
  const { project, assets, formatVersion } = parseManifest(json)
  // Both UI entry points validate the complete archive before changing file grants or
  // replacing history. V3 is now an editor document; its write policy is handled by
  // useRecovery so opening it never upgrades a V2 target implicitly.
  const files = new Map<string, File>()
  for (const [id, item] of assets) {
    const path = 'assets/' + id
    const body = entries.get(path)
    if (!body?.length || body.length !== item.size) throw Error('项目素材缺失或长度不符')
    files.set(
      id,
      new File(
        [
          body.buffer instanceof ArrayBuffer
            ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
            : Uint8Array.from(body),
        ],
        item.name,
        { type: item.mime },
      ),
    )
    entries.delete(path)
  }
  if ([...entries.keys()].some((path) => path !== 'project.json' && path !== 'thumbnail.webp'))
    throw Error('项目包含未登记素材')
  // Assets are still staged. A loaded file can have the same content ID but different metadata.
  const size = warmProject({ project, files: Array.from(files, ([id, file]) => ({ id, file })) })
  if (formatVersion === LEGACY_FORMAT_VERSION && exceedsProjectSize(size)) {
    // decodeArchive returns views of the entire ZIP. Copy only the verified manifest.
    compactManifests.set(project, Uint8Array.from(json))
  } else {
    // A compact number can expand on the next save even if the ZIP itself fits.
    checkProjectSize(size)
  }
  await ensureProjectFonts(project)
  const publishAssets = await prepareProjectAssets(files)
  return { project, publishAssets, formatVersion }
}
