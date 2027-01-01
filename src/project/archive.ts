import { MAX_MANIFEST_BYTES } from './limits.ts'
import { crc32 } from '../crc32.ts'
/** All .pixproj versions use contiguous, uncompressed regular files. */
// ZIP32 reserves all-ones fields for ZIP64. Keep the native reader in sync.
export const MAX_ARCHIVE_BYTES = 0xfffffffe
export { MAX_MANIFEST_BYTES }

const maxEntries = 0xfffe
const localSignature = 0x04034b50
const centralSignature = 0x02014b50
const endSignature = 0x06054b50
const localSize = 30
const centralSize = 46
const endSize = 22
const utf8Flag = 0x0800
const dosDate = 33 // 1980-01-01
const encoder = new TextEncoder()

function invalid(message: string): never {
  throw new Error('项目 ZIP ' + message)
}

function entryLimit(name: string) {
  if (name === 'project.json') return MAX_MANIFEST_BYTES
  if (name === 'thumbnail.webp') return 512 * 1024
  if (name.length === 71 && /^assets\/[0-9a-f]{64}$/.test(name)) return MAX_ARCHIVE_BYTES
  return invalid('包含未允许的条目路径')
}

function checkEntry(name: string, size: number) {
  const limit = entryLimit(name)
  if (name === 'project.json' && size > limit) invalid('清单条目大小超出 ZIP32 格式容量')
  if (!Number.isSafeInteger(size) || size < 1 || size > limit) invalid('条目大小超出范围')
}

function dataView(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

type EntrySizes = ReadonlyMap<string, { byteLength: number }>
export interface ProjectSize {
  manifestBytes: number
  archiveBytes: number
}

export function exceedsProjectSize({ manifestBytes, archiveBytes }: ProjectSize) {
  return manifestBytes > MAX_MANIFEST_BYTES || archiveBytes > MAX_ARCHIVE_BYTES
}

export function checkProjectSize({ manifestBytes, archiveBytes }: ProjectSize) {
  checkEntry('project.json', manifestBytes)
  if (archiveBytes > MAX_ARCHIVE_BYTES) invalid('超过 ZIP32 格式容量')
}

/** Measure a canonical re-save even if its JSON grows beyond the original on-disk budget. */
export function measureArchive(entries: EntrySizes) {
  const manifest = entries.get('project.json')
  if (!manifest) invalid('缺少清单')
  if (entries.size > maxEntries) invalid(`条目数量超过 ${maxEntries}，请减少不同的图片素材`)
  let directoryStart = 0
  let directorySize = 0
  for (const [name, bytes] of entries) {
    if (name !== 'project.json') checkEntry(name, bytes.byteLength)
    directoryStart += localSize + name.length + bytes.byteLength
    directorySize += centralSize + name.length
  }
  const archiveBytes = directoryStart + directorySize + endSize
  return {
    size: { manifestBytes: manifest.byteLength, archiveBytes },
    directoryStart,
    directorySize,
  }
}

export function archiveLayout(entries: EntrySizes) {
  const { size, directoryStart, directorySize } = measureArchive(entries)
  checkProjectSize(size)
  return { total: size.archiveBytes, directoryStart, directorySize }
}

/** Allocate the output once, then copy and release each source independently. */
export function createArchiveWriter(entries: EntrySizes) {
  const { total, directoryStart, directorySize } = archiveLayout(entries)
  const output = new Uint8Array(total)
  const metadata = dataView(output)
  let local = 0
  let central = directoryStart
  const pending = new Map<string, number>()
  for (const [name, entry] of entries) pending.set(name, entry.byteLength)
  const count = pending.size

  function append(name: string, bytes: Uint8Array) {
    if (pending.get(name) !== bytes.byteLength) invalid('写入条目与清单不符')
    pending.delete(name)
    const filename = encoder.encode(name)
    const size = bytes.byteLength
    const crc = crc32(bytes)
    metadata.setUint32(local, localSignature, true)
    metadata.setUint16(local + 4, 10, true)
    metadata.setUint16(local + 6, utf8Flag, true)
    metadata.setUint16(local + 12, dosDate, true)
    metadata.setUint32(local + 14, crc, true)
    metadata.setUint32(local + 18, size, true)
    metadata.setUint32(local + 22, size, true)
    metadata.setUint16(local + 26, filename.length, true)
    output.set(filename, local + localSize)
    output.set(bytes, local + localSize + filename.length)

    metadata.setUint32(central, centralSignature, true)
    metadata.setUint16(central + 4, 20, true)
    metadata.setUint16(central + 6, 10, true)
    metadata.setUint16(central + 8, utf8Flag, true)
    metadata.setUint16(central + 14, dosDate, true)
    metadata.setUint32(central + 16, crc, true)
    metadata.setUint32(central + 20, size, true)
    metadata.setUint32(central + 24, size, true)
    metadata.setUint16(central + 28, filename.length, true)
    metadata.setUint32(central + 42, local, true)
    output.set(filename, central + centralSize)

    local += localSize + filename.length + size
    central += centralSize + filename.length
  }
  function finish() {
    if (pending.size) invalid('写入条目不完整')
    metadata.setUint32(central, endSignature, true)
    metadata.setUint16(central + 8, count, true)
    metadata.setUint16(central + 10, count, true)
    metadata.setUint32(central + 12, directorySize, true)
    metadata.setUint32(central + 16, directoryStart, true)
    return output
  }
  return { append, finish }
}

export function encodeArchive(entries: ReadonlyMap<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const writer = createArchiveWriter(entries)
  for (const [name, bytes] of entries) writer.append(name, bytes)
  return writer.finish()
}

interface Entry {
  name: string
  version: number
  flags: number
  modified: number
  crc: number
  size: number
  offset: number
}

function readName(bytes: Uint8Array, start: number, length: number) {
  if (length < 1 || length > 71) invalid('条目路径长度无效')
  const view = bytes.subarray(start, start + length)
  if (view.some((value) => value > 0x7f)) invalid('条目路径字符无效')
  return String.fromCharCode(...view)
}

function readDirectory(
  bytes: Uint8Array,
  view: DataView,
  directory: number,
  end: number,
  count: number,
) {
  const records: Entry[] = []
  const names = new Set<string>()
  let cursor = directory
  for (let index = 0; index < count; index++) {
    if (cursor + centralSize > end || view.getUint32(cursor, true) !== centralSignature)
      invalid('中央目录记录损坏')
    const version = view.getUint16(cursor + 6, true)
    const flags = view.getUint16(cursor + 8, true)
    const size = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const nameStart = cursor + centralSize
    const external = view.getUint32(cursor + 38, true)
    const unixKind = (external >>> 28) & 15
    if (
      (version !== 10 && version !== 20) ||
      (flags !== 0 && flags !== utf8Flag) ||
      view.getUint16(cursor + 10, true) !== 0 ||
      view.getUint32(cursor + 20, true) !== size ||
      nameStart + nameLength > end ||
      view.getUint16(cursor + 30, true) !== 0 ||
      view.getUint16(cursor + 32, true) !== 0 ||
      view.getUint16(cursor + 34, true) !== 0 ||
      (external & 0x10) !== 0 ||
      (unixKind !== 0 && unixKind !== 8)
    )
      invalid('使用了项目不支持的 ZIP 选项')

    const name = readName(bytes, nameStart, nameLength)
    checkEntry(name, size)
    if (names.has(name)) invalid('包含重复条目')
    names.add(name)
    records.push({
      name,
      version,
      flags,
      modified: view.getUint32(cursor + 12, true),
      crc: view.getUint32(cursor + 16, true),
      size,
      offset: view.getUint32(cursor + 42, true),
    })
    cursor = nameStart + nameLength
  }
  if (cursor !== end || !names.has('project.json')) invalid('中央目录长度或清单无效')
  return records
}

/** Returns read-only-by-convention views of the input after validating the full ZIP. */
export function decodeArchive(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) invalid('超过 ZIP32 格式容量')
  if (bytes.byteLength < endSize) invalid('已截断')
  const view = dataView(bytes)
  const end = bytes.byteLength - endSize
  if (
    view.getUint32(end, true) !== endSignature ||
    view.getUint32(end + 4, true) !== 0 ||
    view.getUint16(end + 20, true) !== 0
  )
    invalid('结束记录无效，项目不支持注释和多卷 ZIP')
  const count = view.getUint16(end + 10, true)
  const directory = view.getUint32(end + 16, true)
  if (
    count < 1 ||
    count > maxEntries ||
    view.getUint16(end + 8, true) !== count ||
    directory + view.getUint32(end + 12, true) !== end
  )
    invalid('中央目录长度或条目数无效')

  const records = readDirectory(bytes, view, directory, end, count)
  records.sort((a, b) => a.offset - b.offset)
  const entries = new Map<string, Uint8Array>()
  let local = 0
  for (const record of records) {
    const { name, version, flags, modified, crc, size, offset } = record
    if (
      offset !== local ||
      local + localSize > directory ||
      view.getUint32(local, true) !== localSignature
    )
      invalid('条目重叠、缺失或本地记录损坏')
    const nameLength = view.getUint16(local + 26, true)
    const start = local + localSize + nameLength
    const next = start + size
    if (
      next > directory ||
      view.getUint16(local + 4, true) !== version ||
      view.getUint16(local + 6, true) !== flags ||
      view.getUint16(local + 8, true) !== 0 ||
      view.getUint32(local + 10, true) !== modified ||
      view.getUint32(local + 14, true) !== crc ||
      view.getUint32(local + 18, true) !== size ||
      view.getUint32(local + 22, true) !== size ||
      view.getUint16(local + 28, true) !== 0 ||
      readName(bytes, local + localSize, nameLength) !== name
    )
      invalid('本地记录与中央目录不一致')
    const payload = bytes.subarray(start, next)
    if (crc32(payload) !== crc) invalid('条目校验失败')
    entries.set(name, payload)
    local = next
  }
  if (local !== directory) invalid('数据区包含多余内容')
  return entries
}
