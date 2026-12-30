export const collections = [
  'atelier',
  'doodles',
  'collage',
  'pixel',
  'freehand',
  'blob',
  'emoji',
] as const
export type Collection = (typeof collections)[number]
function collectionLabel(key: Collection, file: string) {
  switch (key) {
    case 'collage':
      return file.startsWith('kit/') ? 'Kitbitz' : 'Open Collage'
    case 'doodles':
      return file.startsWith('gw/') ? '开源贴纸' : '涂鸦手绘'
    case 'pixel':
      return '像素贴纸'
    case 'freehand':
      return '蓝黑手绘'
    case 'atelier':
      return '手帐装饰'
    case 'blob':
    case 'emoji':
      return 'Emoji'
  }
}

export type AssetRecord = {
  id: string
  name: string
  category: string
  tags: string
  file: string
  author: string
  license: string
  notice: string
  source: string
  evidence: string
  group?: string
  emoji?: string
  aliases?: string[]
}

export function searchText(text: string) {
  return text.toLowerCase().replace(/[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]/gu, '')
}

async function loadCollection(collection: Collection) {
  const path = '/materials/' + collection + '/'
  const response = await fetch(path + 'index.json')
  if (!response.ok) throw Error('无法读取内置素材清单')
  const entries: AssetRecord[] = await response.json()
  return entries.map((item) => {
    const { group, emoji, category } = item
    const codes = emoji ? [emoji, ...(item.aliases ?? [])].map(searchText) : []
    const tags = [item.tags, group, item.author, item.license].join(' ')
    return {
      ...item,
      codes,
      tags,
      collection: collectionLabel(collection, item.file),
      preview: path + item.file,
      evidence: path + item.evidence,
      searchable: searchText([item.name, category, tags, ...codes].join(' ')),
    }
  })
}
export type Builtin = Awaited<ReturnType<typeof loadCollection>>[number]

// Only metadata is retained. A failed local read is retried when the library reopens.
const cache = new Map<Collection, Promise<Builtin[]>>()
export function builtinCollection(key: Collection) {
  const pending =
    cache.get(key) ??
    loadCollection(key).catch((error) => {
      cache.delete(key)
      throw error
    })
  cache.set(key, pending)
  return pending
}

export async function builtinFile(id: string) {
  const prefix = id.split('-')[0]
  const key = collections.find((key) => key === prefix)
  const item = key && (await builtinCollection(key)).find((entry) => entry.id === id)
  if (!item) throw Error('找不到内置素材')
  return item
}
