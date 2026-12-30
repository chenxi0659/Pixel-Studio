import { isArtRecipe } from '../core/artRecipe'
import type { ArtRecipe } from '../model'

export const artPresetsKey = 'pixel-studio:art-recipes:v1'
export const presetLimit = 30
export const presetNameLimit = 24
export type ArtPreset = { name: string; recipe: ArtRecipe }
type Snapshot = { status: 'ok'; raw: string | null; items: ArtPreset[] }
type Library = Snapshot | { status: 'invalid'; raw: string } | { status: 'unavailable' }

function validList(value: unknown): value is ArtPreset[] {
  if (!Array.isArray(value) || value.length > presetLimit) return false
  const names = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Object.keys(entry).length !== 2) return false
    const { name, recipe } = entry as Record<string, unknown>
    if (
      !Object.hasOwn(entry, 'name') ||
      !Object.hasOwn(entry, 'recipe') ||
      typeof name !== 'string' ||
      !name ||
      name.length > presetNameLimit ||
      name.trim() !== name ||
      /[\p{Cc}\p{Cs}]/u.test(name) ||
      names.has(name) ||
      !isArtRecipe(recipe)
    )
      return false
    names.add(name)
  }
  return true
}

export function readArtPresets(): Library {
  let raw: string | null
  try {
    raw = localStorage.getItem(artPresetsKey)
  } catch {
    return { status: 'unavailable' }
  }
  if (raw === null) return { status: 'ok', raw, items: [] }
  try {
    // Bound parsing even if another version or a damaged profile filled this key.
    const items: unknown = raw.length <= 32768 && JSON.parse(raw)
    if (validList(items)) return { status: 'ok', raw, items }
  } catch {
    // Preserve the original until the user explicitly confirms a reset.
  }
  return { status: 'invalid', raw }
}

export function writeArtPresets(current: Library, items: ArtPreset[]): Snapshot {
  if (current.status === 'unavailable' || (current.status === 'invalid' && items.length))
    throw Error('无法读取原有风格，请重新打开「我的风格」。')
  if (!validList(items)) throw Error('请检查风格名称和参数。')
  const raw = JSON.stringify(items)
  try {
    if (localStorage.getItem(artPresetsKey) === current.raw) {
      localStorage.setItem(artPresetsKey, raw)
      return { status: 'ok', raw, items }
    }
  } catch {
    throw Error('无法写入本机，原有风格已保留。请检查存储权限和可用空间。')
  }
  throw Error('本机风格已变化，请重新打开「我的风格」后再试。')
}
