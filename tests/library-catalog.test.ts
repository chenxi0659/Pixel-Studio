import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { catalog, categories, type Drawing } from '../src/library/catalog'
import { verifyLibrary } from '../src/library/verify'

const first = catalog[0]
const files = new Map(catalog.map(({ source }) => [source, readFileSync(source, 'utf8')]))

describe('内置图案的逐文件来源校验', () => {
  it('核对真实文件、证明和八类清单', () => {
    expect(() => verifyLibrary()).not.toThrow()
    expect(new Set(catalog.map((item) => item.category))).toEqual(new Set(categories))
    expect(catalog.filter(({ styles }) => styles.includes('film')).map(({ id }) => id)).toEqual(
      expect.arrayContaining(['frame-film', 'stamp-date', 'texture-light']),
    )
  })

  it.each([
    { id: 'unreviewed' },
    { source: catalog[1].source },
    { author: '' },
    { license: '' },
    { commercial: false },
    { redistribution: false },
    { attribution: '' },
    { evidence: '' },
    { license: 'MIT' },
    { category: '其他' },
    { tags: '' },
    { styles: [] },
  ])('拒绝来源或条件不符的记录 %j', (changes) => {
    const changed = { ...first, ...changes } as Drawing
    expect(() => verifyLibrary([changed, ...catalog.slice(1)], files)).toThrow()
  })

  it('拒绝重复 ID、漏登记及未知文件', () => {
    expect(() => verifyLibrary([...catalog, first], files)).toThrow(/重复/)
    expect(() => verifyLibrary(catalog.slice(1), files)).toThrow(/清单/)
    expect(() => verifyLibrary(catalog, new Map(files).set('extra.svg', '<svg/>'))).toThrow(/清单/)
  })

  it('拒绝缺失或被替换的文件及空证明', () => {
    const missing = new Map(files)
    missing.delete(first.source)
    expect(() => verifyLibrary(catalog, missing)).toThrow(/缺失/)
    expect(() => verifyLibrary(catalog, missing.set(first.source, '<svg/>'))).toThrow(/更改/)
    expect(() => verifyLibrary(catalog, files, '')).toThrow(/证明/)
  })
})
