import { describe, expect, it } from 'vitest'
import { decodeArchive, encodeArchive } from './archive'

const asset = 'assets/' + 'a'.repeat(64)
const utf8 = (value: string) => new TextEncoder().encode(value)
const manifest = utf8('{"title":"项目"}')
const fixture = () =>
  encodeArchive(
    new Map([
      ['project.json', manifest],
      [asset, new Uint8Array([0, 1, 252, 255])],
      ['thumbnail.webp', new Uint8Array([101])],
    ]),
  )
const words = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const directoryStart = (bytes: Uint8Array) => words(bytes).getUint32(bytes.length - 6, true)

describe('project ZIP STORE', () => {
  it('round-trips exact bytes including sliced inputs', () => {
    const original = fixture()
    const framed = new Uint8Array(original.length + 17)
    framed.set(original, 9)
    const found = decodeArchive(framed.subarray(9, 9 + original.length))
    expect([...found.keys()]).toEqual(['project.json', asset, 'thumbnail.webp'])
    expect(found.get('project.json')).toEqual(manifest)
    expect(found.get(asset)).toEqual(new Uint8Array([0, 1, 252, 255]))
    expect(found.get('thumbnail.webp')).toEqual(new Uint8Array([101]))
  })

  it('writes a standard ZIP CRC-32 test vector and STORE method', () => {
    const bytes = encodeArchive(new Map([['project.json', utf8('123456789')]]))
    const view = words(bytes)
    const directory = directoryStart(bytes)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint16(8, true)).toBe(0)
    expect(view.getUint32(14, true)).toBe(0xcbf43926)
    expect(view.getUint32(directory + 16, true)).toBe(0xcbf43926)
  })

  it.each(['../project.json', 'assets/../../bad', asset.toUpperCase(), asset + '\n', 'meta.json'])(
    'rejects a noncanonical path on write: %j',
    (name) => {
      expect(() =>
        encodeArchive(
          new Map([
            ['project.json', manifest],
            [name, utf8('data')],
          ]),
        ),
      ).toThrow('条目路径')
    },
  )

  it('requires a manifest and checks declared entry budgets', () => {
    expect(() => encodeArchive(new Map([[asset, utf8('data')]]))).toThrow('清单')
    const manifest = new Uint8Array(4 * 1024 * 1024 + 1)
    const large = encodeArchive(new Map([['project.json', manifest]]))
    expect(decodeArchive(large).get('project.json')?.length).toBe(manifest.length)
    const bytes = fixture()
    const central = directoryStart(bytes)
    words(bytes).setUint32(central + 20, 0xffffffff, true)
    words(bytes).setUint32(central + 24, 0xffffffff, true)
    expect(() => decodeArchive(bytes)).toThrow('项目 ZIP')
  })

  it('rejects truncation and trailing data', () => {
    const bytes = fixture()
    for (const length of [0, 21, 30, bytes.length - 1])
      expect(() => decodeArchive(bytes.subarray(0, length))).toThrow('项目 ZIP')
    const extended = new Uint8Array(bytes.length + 1)
    extended.set(bytes)
    expect(() => decodeArchive(extended)).toThrow('结束记录')
  })

  it('rejects altered payloads and disconnects between headers', () => {
    const corrupted = fixture()
    corrupted[30 + 'project.json'.length + 3] ^= 1
    expect(() => decodeArchive(corrupted)).toThrow('条目校验失败')
    const mismatch = fixture()
    mismatch[30] = 88
    expect(() => decodeArchive(mismatch)).toThrow('中央目录不一致')
  })

  it('rejects unsupported central directory options', () => {
    for (const [offset, value] of [
      [10, 8], // deflate
      [8, 8], // data descriptor
      [34, 1], // another disk
      [30, 1], // extra field
    ]) {
      const bytes = fixture()
      words(bytes).setUint16(directoryStart(bytes) + offset, value, true)
      expect(() => decodeArchive(bytes)).toThrow('不支持')
    }
  })

  it('rejects duplicate central names and local offsets', () => {
    const two = encodeArchive(
      new Map([
        ['project.json', manifest],
        [asset, utf8('one')],
        ['assets/' + 'b'.repeat(64), utf8('two')],
      ]),
    )
    const second = directoryStart(two) + 46 + 'project.json'.length
    const third = second + 46 + asset.length
    const duplicate = two.slice()
    duplicate.set(utf8(asset), third + 46)
    expect(() => decodeArchive(duplicate)).toThrow('重复条目')

    const overlap = two.slice()
    const view = words(overlap)
    view.setUint32(third + 42, view.getUint32(second + 42, true), true)
    expect(() => decodeArchive(overlap)).toThrow('条目重叠')
  })
})
