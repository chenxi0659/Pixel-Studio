import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { catalog, categories } from './catalog.ts'
import { collections, type AssetRecord } from './collections.ts'

export function verifyCollections() {
  const root = 'public/materials/'
  const approved: Record<string, string> = JSON.parse(
    readFileSync('src/library/sources/reviewed.json', 'utf8'),
  )
  const files = new Set<string>()
  const ids = new Set(catalog.map((item) => item.id))
  const images = new Set<string>()
  const sources = new Set<string>()
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue
    const path = file.parentPath.replaceAll('\\', '/') + '/' + file.name
    const key = path.slice(root.length)
    if (!file.isFile() || !Object.hasOwn(approved, key))
      throw Error('未经核验的内置素材文件：' + key)
    const bytes = /\.(json|svg|txt)$/u.test(key)
      ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
      : readFileSync(path)
    if (createHash('sha256').update(bytes).digest('hex') !== approved[key])
      throw Error('内置素材或证明已更改：' + key)
    files.add(key)
  }
  if (files.size !== Object.keys(approved).length) throw Error('内置素材或许可文件缺失')
  for (const pack of collections) {
    const items: AssetRecord[] = JSON.parse(readFileSync(root + pack + '/index.json', 'utf8'))
    for (const item of items) {
      const { id, name, category, source, file, author, license, tags, evidence, notice } = item
      const key = pack + '/' + file
      if (
        ids.has(id) ||
        !id.startsWith(pack + '-') ||
        id.length > 128 ||
        !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/u.test(id)
      )
        throw Error('重复或无效的内置素材 ID：' + id)
      if (
        ![...categories, 'Emoji'].includes(category) ||
        !name.trim() ||
        !tags.trim() ||
        /[\\/]/u.test(name) ||
        (category === 'Emoji' && (!item.emoji || !item.group))
      )
        throw Error('内置素材元数据无效：' + id)
      if (
        !source.startsWith('https://') ||
        !author.trim() ||
        !license.trim() ||
        !notice.trim() ||
        !files.has(pack + '/' + evidence) ||
        !files.has(key)
      )
        throw Error('缺少素材或授权证明：' + id)
      if (sources.has(source) || images.has(key)) throw Error('重复收录素材：' + id)
      ids.add(id)
      sources.add(source)
      images.add(key)
    }
  }
  if (ids.size > 15000) throw Error('内置素材总量超过 15000 张')
  for (const file of files)
    if (!/\.(json|txt)$/u.test(file) && !images.has(file)) throw Error('内置素材未登记：' + file)
}
