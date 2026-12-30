import { isArtRecipe } from '../core/artRecipe'
import type { ArtRecipe } from '../model'

export const artPresetsKey = 'pixel-studio:art-recipes:v1'
export const presetLimit = 30
export const presetNameLimit = 24
export type ArtPreset = { name: string; recipe: ArtRecipe }
type Snapshot = { status: 'ok'; raw: string | null; items: ArtPreset[] }
type Library = Snapshot | { status: 'invalid'; raw: string } | { status: 'unavailable' }

export function visibleName(name: string) {
  // A variation selector after a pictograph is an ordinary part of emoji input.
  const text = name.replace(/(\p{Extended_Pictographic})\ufe0f/gu, '$1')
  return (
    !/[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/u.test(text) &&
    /[\p{L}\p{N}\p{P}\p{S}]/u.test(text)
  )
}

// Keep older records usable even if their names are no longer allowed on new presets.
export function displayName(name: string) {
  if (visibleName(name) && !name.startsWith('⟦U+')) return name
  const codes = Array.from(name, (c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`)
  return `⟦${codes.join(' ')}⟧`
}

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

export async function writeArtPresets(current: Library, items: ArtPreset[]): Promise<Snapshot> {
  if (current.status === 'unavailable' || (current.status === 'invalid' && items.length))
    throw Error('无法读取原有风格，请重新打开「我的风格」。')
  if (!validList(items)) throw Error('请检查风格名称和参数。')
  for (const item of items) {
    if (!visibleName(item.name) && !(current.status === 'ok' && current.items.includes(item)))
      throw Error('请使用可见的风格名称。')
  }
  const raw = JSON.stringify(items)
  // The draft lock only covers the window that owns recovery. Other windows can
  // still edit styles, so serialize the comparison and replacement separately.
  const failed = '无法写入本机，原有风格已保留。请检查存储权限和可用空间。'
  let result: 'busy' | 'stale' | 'saved'
  try {
    result = await navigator.locks.request(artPresetsKey, { ifAvailable: true }, (lock) => {
      if (!lock) return 'busy' as const
      if (localStorage.getItem(artPresetsKey) !== current.raw) return 'stale' as const
      localStorage.setItem(artPresetsKey, raw)
      return 'saved' as const
    })
  } catch {
    throw Error(failed)
  }
  if (result === 'busy') throw Error('其他窗口正在保存风格，请稍后再试。')
  if (result === 'stale') throw Error('本机风格已变化，请重新打开「我的风格」后再试。')
  return { status: 'ok', raw, items }
}
