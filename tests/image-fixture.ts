import { vi } from 'vitest'

// State tests exercise the real project schema and archive sizing without decoding an image.
export const imageAssetId = 'a'.repeat(64)
vi.mock('../src/assets', () => ({
  getAsset(id: string) {
    if (id !== imageAssetId) throw Error('未登记测试素材')
    return { file: new File(['pixels'], 'fixture.png', { type: 'image/png' }) }
  },
}))
