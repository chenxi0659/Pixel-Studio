import { afterEach, expect, it, vi } from 'vitest'
import { artRecipes } from '../src/core/artRecipe'
import {
  artPresetsKey,
  displayName,
  readArtPresets,
  writeArtPresets,
  type ArtPreset,
} from '../src/ui/artPresets'

const recipe = { ...artRecipes[0].recipe, tilt: 45, color: '#ABC123' }
const preset = (name: string): ArtPreset => ({ name, recipe })
const saved = preset('夏日')
const original = JSON.stringify([saved])
const full = [preset('A'), preset('a'), preset('🌊'.repeat(12))]
for (let i = 1; i <= 27; i++) full.push(preset(`风格 ${i}`))

function mockStorage(raw: string | null = null) {
  vi.stubGlobal('navigator', {
    locks: {
      request: (key: string, options: LockOptions, run: LockGrantedCallback<unknown>) => {
        expect(key).toBe(artPresetsKey)
        expect(options.ifAvailable).toBe(true)
        return run({ name: key, mode: 'exclusive' })
      },
    },
  })
  const storage = {
    raw,
    getItem: vi.fn((key: string): string | null => (key === artPresetsKey ? storage.raw : null)),
    setItem: vi.fn((key: string, value: string) => {
      if (key === artPresetsKey) storage.raw = value
    }),
  }
  vi.stubGlobal('localStorage', storage)
  return storage
}

afterEach(() => vi.unstubAllGlobals())

it('round-trips 30 ordered recipes with case-sensitive names up to 24 UTF-16 units', async () => {
  expect(artPresetsKey).toBe('pixel-studio:art-recipes:v1')
  const storage = mockStorage()
  const empty = readArtPresets()
  expect(empty).toEqual({ status: 'ok', raw: null, items: [] })
  const next = await writeArtPresets(empty, full)
  expect(next).toEqual({ status: 'ok', raw: storage.raw, items: full })
  expect(readArtPresets()).toEqual(next)
  expect(JSON.parse(storage.raw!)).toEqual(full)
  const updated = await writeArtPresets(next, [saved])
  expect(updated).toEqual({ status: 'ok', raw: storage.raw, items: [saved] })
})

it.each([
  ...['', ' 夏', '夏 ', '🌊'.repeat(12) + 'x', '夏\x00日', '夏\x1f日', '夏\x7f日'].map((name) => ({
    reason: `invalid name ${JSON.stringify(name)}`,
    items: [preset(name)],
  })),
  { reason: 'duplicate name', items: [saved, { ...saved, recipe: artRecipes[1].recipe }] },
  { reason: '31 entries', items: [...full, saved] },
  { reason: 'image reference', items: [{ ...saved, assetId: 'photo' }] },
  { reason: 'layout seed', items: [{ ...saved, recipe: { ...recipe, seed: 42 } }] },
  { reason: 'out-of-range tilt', items: [{ ...saved, recipe: { ...recipe, tilt: 46 } }] },
])('rejects $reason on both write and read without discarding data', async ({ items }) => {
  const storage = mockStorage(original)
  const current = readArtPresets()
  await expect(writeArtPresets(current, items)).rejects.toThrow()
  expect(storage.raw).toBe(original)
  storage.raw = JSON.stringify(items)
  expect(readArtPresets()).toEqual({ status: 'invalid', raw: storage.raw })
  expect(storage.setItem).not.toHaveBeenCalled()
})

it.each(['{', '{}', '[null]', '[{"name":"夏日","recipe":{}}]'])(
  'preserves corrupt data %s until explicitly reset',
  async (raw) => {
    const storage = mockStorage(raw)
    const current = readArtPresets()
    expect(current).toEqual({ status: 'invalid', raw })
    await expect(writeArtPresets(current, [saved])).rejects.toThrow()
    expect(storage.raw).toBe(raw)
    const reset = await writeArtPresets(current, [])
    expect(reset).toEqual({ status: 'ok', raw: storage.raw, items: [] })
    expect(readArtPresets()).toEqual(reset)
  },
)

it.each([null, '[]', '{'])(
  'blocks stale edits and resets even for equivalent JSON (%s)',
  async (raw) => {
    const storage = mockStorage(raw)
    const current = readArtPresets()
    storage.raw = ' [ ] '
    await expect(writeArtPresets(current, raw === '{' ? [] : [saved])).rejects.toThrow('已变化')
    expect(storage.setItem).not.toHaveBeenCalled()
  },
)

it('refuses an unavailable snapshot even after access returns', async () => {
  const storage = mockStorage(original)
  storage.getItem.mockImplementationOnce(() => {
    throw new DOMException('Denied', 'SecurityError')
  })
  const unavailable = readArtPresets()
  expect(unavailable).toEqual({ status: 'unavailable' })
  await expect(writeArtPresets(unavailable, [])).rejects.toThrow()
  expect(storage.setItem).not.toHaveBeenCalled()
})

it('preserves the previous recipes if a write exceeds quota', async () => {
  const storage = mockStorage(original)
  storage.setItem.mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError')
  })
  const current = readArtPresets()
  await expect(writeArtPresets(current, [preset('冬日')])).rejects.toThrow('无法写入')
  expect(storage.setItem).toHaveBeenCalledOnce()
  expect(storage.raw).toBe(original)
})

it('distinguishes escaped legacy names from literal text and accepts pictographs', () => {
  const labels = ['\u200b', 'U+200B', '⟦U+200B⟧'].map(displayName)
  expect(new Set(labels).size).toBe(3)
  expect(displayName('☀️')).toBe('☀️')
})

it.each(['\u200b', 'A\u202e', '\u200d\ufe0f', 'A\u2060B', '\u2800'])(
  'rejects new hidden names but preserves older entries (%j)',
  async (name) => {
    const old = preset(name)
    const storage = mockStorage(JSON.stringify([old]))
    const current = readArtPresets()
    if (current.status !== 'ok') throw Error('Unexpected invalid library')
    await writeArtPresets(current, [...current.items, saved])
    expect(JSON.parse(storage.raw!)).toEqual([old, saved])
    await expect(writeArtPresets(readArtPresets(), [old])).rejects.toThrow('可见')
  },
)
