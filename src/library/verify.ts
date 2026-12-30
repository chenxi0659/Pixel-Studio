import { verifyCollections } from './verifyCollections.ts'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { catalog, categories, origin } from './catalog.ts'
import { reviewed } from './review.ts'

// Only used by Vite and tests. An unreviewed file must never enter a distributable build.
const root = 'src/library/drawings/'
function digest(value: string) {
  return createHash('sha256').update(value.replace(/\r\n/g, '\n')).digest('hex')
}

export function verifyLibrary(
  entries = catalog,
  files: ReadonlyMap<string, string> = new Map(
    readdirSync(root).map((name) => [root + name, readFileSync(root + name, 'utf8')]),
  ),
  evidence = readFileSync(origin.evidence, 'utf8'),
) {
  const seen = new Set<string>()
  if (digest(evidence) !== reviewed.proof) throw Error('内置素材来源证明缺失或已更改')
  for (const entry of entries) {
    const { id, source, name, category, tags, styles } = entry
    if (seen.has(id)) throw Error(`重复的素材 ID：${id}`)
    seen.add(id)
    if (!Object.hasOwn(reviewed.files, id) || source !== `${root}${id}.svg`)
      throw Error(`未经核验的内置素材：${id}`)
    if (
      !categories.includes(category) ||
      !name.trim() ||
      !tags.trim() ||
      !styles.length ||
      styles.some((s) => !['film', 'instant', 'torn'].includes(s))
    )
      throw Error(`素材分类或标签无效：${id}`)
    if (
      entry.commercial !== true ||
      entry.redistribution !== true ||
      !entry.attribution?.trim() ||
      !entry.author?.trim() ||
      !entry.license?.trim() ||
      Object.entries(origin).some(([key, value]) => entry[key as keyof typeof origin] !== value)
    )
      throw Error(`缺少许可或授权不足：${id}`)
    const svg = files.get(source)
    if (!svg || digest(svg) !== reviewed.files[id]) throw Error(`素材文件缺失或已更改：${id}`)
  }
  if (seen.size !== files.size || seen.size !== Object.keys(reviewed.files).length)
    throw Error('素材清单与已核验文件不一致')
  if (categories.some((category) => !entries.some((entry) => entry.category === category)))
    throw Error('内置素材分类不完整')
  if (entries === catalog) verifyCollections()
}
