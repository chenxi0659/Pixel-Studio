import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import {
  ChevronLeft,
  ChevronRight,
  Smile,
  Folder,
  Heart,
  Images,
  Plus,
  Search,
  Sparkles,
  Sticker,
  Trash2,
  X,
} from 'lucide-react'
import { artRecipes } from '../core/artRecipe'
import { categories, origin as rights } from '../library/catalog'
import { collections, builtinCollection, searchText, type Builtin } from '../library/collections'
import { drawings } from '../library/images'
import { chooseMaterials } from '../library/materials'
import {
  addPack,
  readLibrary,
  removePack,
  setFavorite,
  type LibraryState,
} from '../library/storage'
import type { Actions } from '../model'
import type { LibraryRequest } from './MaterialButton'
import { Button } from './primitives'
import './MaterialLibrary.css'

type Props = LibraryRequest & { insert: Actions['insertMaterial']; close: () => void }
type Material = {
  id: string
  name: string
  category: string
  tags: string
  preview: string | Blob
  pack?: string
  dimensions?: string
}

function Picture({ item, large = false }: { item: Material; large?: boolean }) {
  const ref = useRef<HTMLImageElement>(null)
  const [size, setSize] = useState('')
  useEffect(() => {
    const image = ref.current!
    const source = item.preview
    if (typeof source === 'string') {
      image.src = source
      return
    }
    const url = URL.createObjectURL(source)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [item.preview])
  return (
    <>
      <span className="ps-material-image">
        <img
          ref={ref}
          loading={large ? 'eager' : 'lazy'}
          draggable={false}
          alt={large ? item.name : ''}
          onLoad={
            large
              ? ({ currentTarget: img }) => setSize(`${img.naturalWidth} × ${img.naturalHeight}`)
              : undefined
          }
        />
      </span>
      {large && (
        <small>
          {item.category} · {item.dimensions || size} px
        </small>
      )}
    </>
  )
}

const pageSize = 48

function Credit({ item }: { item: Builtin }) {
  const [text, setText] = useState('')
  return (
    <div className="ps-material-credit">
      <p>
        {item.author} · {item.license}
        <br />
        {item.notice}
      </p>
      <details
        onToggle={(event) => {
          if (!event.currentTarget.open || text) return
          fetch(item.evidence)
            .then(async (response) => {
              // A missing packaged resource can fall back to the app's HTML with status 200.
              if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
                throw Error()
              const license = await response.text()
              if (!license.trim() || /^\s*<(?:!doctype\s+html|html)\b/iu.test(license))
                throw Error()
              return license
            })
            .then(setText, () => setText('无法读取许可文件'))
        }}
      >
        <summary>来源与许可原文</summary>
        <p>{item.source}</p>
        <pre>{text}</pre>
      </details>
    </div>
  )
}

const message = (error: unknown) => (error instanceof Error ? error.message : '无法操作本机素材库')

export function MaterialLibrary({ origin, frame, insert, close }: Props) {
  const style = artRecipes.find(({ recipe }) => recipe.frame === frame)?.name
  const search = useRef<HTMLInputElement>(null)
  const returnFocus = useRef<HTMLElement | 'search' | null>(null)
  const [library, setLibrary] = useState<LibraryState | null>(null)
  const [warning, setWarning] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const [mode, setMode] = useState<'browse' | 'create' | 'delete'>('browse')
  const [name, setName] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(frame ? 'recommend' : 'all')
  const [choice, setChoice] = useState('')
  const [builtins, setBuiltins] = useState<Builtin[]>([])
  const [page, setPage] = useState(0)
  const [group, setGroup] = useState('')
  const packs = library?.packs ?? []
  const favorites = new Set(library?.favorites)
  const pack = packs.find((p) => p.id === filter)
  const personal: Material[] = packs.flatMap((p) =>
    p.items.map((item) => ({
      id: item.id,
      name: item.file.name,
      category: p.name,
      tags: '本机 自定义',
      pack: p.id,
      dimensions: `${item.width} × ${item.height}`,
      preview: item.thumbnail,
    })),
  )
  const recommended = drawings.filter((item) => frame && item.styles.includes(frame))
  const normalized = searchText(query).trim()
  const terms = normalized.split(/\s+/u)
  const exactEmoji = normalized && builtins.some((item) => item.codes.includes(normalized))
  const matches: (Material | Builtin)[] = []
  const groups = new Set<string>()
  function include(item: Material | Builtin) {
    const credit = 'collection' in item ? item : undefined
    if (filter === 'favorites' && !favorites.has(item.id)) return
    if (
      !['all', 'favorites', 'recommend'].includes(filter) &&
      (('pack' in item && item.pack) || item.category) !== filter
    )
      return
    if (filter === 'all' || filter === 'Emoji') {
      const section =
        filter === 'Emoji'
          ? credit?.group
          : (credit?.collection ?? ('pack' in item ? '本机导入' : '原创图案'))
      if (section) groups.add(section)
      if (group && group !== section) return
    }
    if (exactEmoji && credit?.emoji && !credit.codes.includes(normalized)) return
    const text = credit?.searchable ?? searchText([item.name, item.category, item.tags].join(' '))
    if (terms.every((term) => text.includes(term))) matches.push(item)
  }
  if (filter === 'recommend') {
    for (const item of recommended) include(item)
  } else {
    for (const item of drawings) include(item)
    for (const item of personal) include(item)
    for (const item of builtins) include(item)
  }
  const pages = Math.ceil(matches.length / pageSize)
  // Local packs and the built-in indexes can finish in either order. Follow the chosen
  // item even if newly loaded matches push it across a page boundary.
  const index = choice ? matches.findIndex((item) => item.id === choice) : -1
  const current = index >= 0 ? Math.floor(index / pageSize) : Math.max(0, Math.min(page, pages - 1))
  const visible = matches.slice(current * pageSize, (current + 1) * pageSize)
  const selected = index >= 0 ? matches[index] : visible[0]
  function turn(next: number) {
    setPage(next)
    setChoice('')
    setError('')
  }
  const favorite = !!selected && favorites.has(selected.id)

  useEffect(() => {
    let active = true
    Promise.allSettled(collections.map(builtinCollection)).then((results) => {
      if (!active) return
      setBuiltins(results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])))
      if (results.some((result) => result.status === 'rejected'))
        setWarning('部分内置素材包未能加载，请重新打开素材库。')
    })
    readLibrary().then(
      (next) => {
        if (active) setLibrary(next)
      },
      (reason) => {
        if (active) setWarning(`${message(reason)}。仍可使用内置素材。`)
      },
    )
    return () => {
      active = false
    }
  }, [])

  useLayoutEffect(() => {
    if (working) return
    const target = returnFocus.current
    returnFocus.current = null
    if (!target) return
    if (target !== 'search' && target.isConnected && !target.matches(':disabled'))
      target.focus({ preventScroll: true })
    else search.current?.focus()
  }, [working, mode])

  function browse(next = filter) {
    if (mode !== 'browse') returnFocus.current = 'search'
    setMode('browse')
    setError('')
    setFilter(next)
    setPage(0)
    setGroup('')
    setChoice('')
    setQuery('')
    setConfirmed(false)
    setName('')
  }

  async function perform(job: () => Promise<void>) {
    if (working) return
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setWorking(true)
    setError('')
    try {
      await job()
    } catch (error) {
      setError(message(error))
    } finally {
      setWorking(false)
    }
  }

  function create() {
    return perform(async () => {
      const items = await chooseMaterials()
      if (!items.length) return
      const next = await addPack(name, items)
      setLibrary(next)
      browse(next.packs.find((p) => p.items.some((i) => i.id === items[0].id))?.id ?? 'all')
    })
  }

  function category(key: string, label: string, icon?: React.ReactNode) {
    return (
      <Button
        key={key}
        size="small"
        title={label}
        aria-pressed={filter === key}
        onClick={() => browse(key)}
      >
        {icon}
        <span>{label}</span>
      </Button>
    )
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !working) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content
          className="ps-materials"
          aria-busy={working}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            search.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const target = origin.isConnected
              ? origin
              : document.querySelector<HTMLButtonElement>('.ps-library-trigger')
            target?.focus({ preventScroll: true })
          }}
          onKeyDown={(event) => {
            if (
              event.repeat &&
              (event.key === ' ' || event.key === 'Enter') &&
              event.target instanceof HTMLButtonElement
            )
              event.preventDefault()
          }}
          onEscapeKeyDown={(event) => {
            if (working || mode !== 'browse') event.preventDefault()
            if (!working && mode !== 'browse') browse()
          }}
        >
          <header>
            <Dialog.Title>
              <Sticker />
              素材库
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              选择素材预览，插入为独立图片图层。
            </Dialog.Description>
            {mode === 'browse' && (
              <label className="ps-material-search">
                <Search />
                <input
                  ref={search}
                  type="search"
                  disabled={working}
                  aria-label="搜索素材"
                  placeholder="搜索名称、分类或关键词"
                  value={query}
                  onChange={(e) => {
                    setPage(0)
                    setQuery(e.target.value)
                    setChoice('')
                    setError('')
                  }}
                />
              </label>
            )}
            <Dialog.Close asChild>
              <Button aria-label="关闭素材库" disabled={working}>
                <X />
              </Button>
            </Dialog.Close>
          </header>
          {mode === 'browse' ? (
            <div className="ps-material-body" inert={working}>
              <nav aria-label="素材分类">
                {category('all', '全部素材', <Images />)}
                {category('favorites', '我的收藏', <Heart />)}
                {style && category('recommend', `${style}推荐`, <Sparkles />)}
                <small>内置分类</small>
                {category('Emoji', 'Emoji', <Smile />)}
                {categories.map((label) => category(label, label))}
                <small>本机素材包</small>
                {packs.map((p) => category(p.id, p.name, <Folder />))}
                <Button
                  disabled={!library}
                  size="small"
                  variant="outline"
                  onClick={() => {
                    setError('')
                    setMode('create')
                  }}
                >
                  <Plus />
                  导入素材
                </Button>
              </nav>
              <div className="ps-material-list">
                <div className="ps-material-count">
                  <span role="status">{matches.length} 项素材</span>
                  {(filter === 'Emoji' || filter === 'all') && (
                    <select
                      aria-label={filter === 'Emoji' ? 'Emoji 分类' : '素材来源'}
                      value={group}
                      onChange={(event) => {
                        setGroup(event.target.value)
                        turn(0)
                      }}
                    >
                      <option value="">{filter === 'Emoji' ? '全部表情' : '全部来源'}</option>
                      {[...groups].map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  )}
                  {pages > 1 && (
                    <div className="ps-material-pages">
                      <Button
                        size="small"
                        aria-label="上一页"
                        disabled={current === 0}
                        onClick={() => turn(current - 1)}
                      >
                        <ChevronLeft />
                      </Button>
                      <span>
                        {current + 1} / {pages}
                      </span>
                      <Button
                        size="small"
                        aria-label="下一页"
                        disabled={current + 1 === pages}
                        onClick={() => turn(current + 1)}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  )}
                  {pack && (
                    <Button
                      size="small"
                      onClick={() => {
                        setError('')
                        setMode('delete')
                      }}
                    >
                      <Trash2 />
                      删除素材包
                    </Button>
                  )}
                </div>
                <div
                  className="ps-material-grid"
                  key={JSON.stringify([filter, query, current, group])}
                >
                  {visible.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      aria-label={'预览 ' + item.name}
                      aria-pressed={item.id === selected?.id}
                      onClick={() => {
                        setChoice(item.id)
                        setError('')
                      }}
                    >
                      <Picture item={item} />
                      {favorites.has(item.id) && <Heart fill="currentColor" />}
                      <bdi>{item.name}</bdi>
                    </button>
                  ))}
                  {!matches.length && (
                    <p>
                      {filter === 'favorites' && !query ? '还没有收藏的素材' : '未找到匹配的素材'}
                    </p>
                  )}
                </div>
              </div>
              <section className="ps-material-detail" aria-label="素材预览">
                {selected ? (
                  <>
                    <div>
                      <Picture key={selected.id} item={selected} large />
                      <h3>
                        <bdi>{selected.name}</bdi>
                      </h3>
                      {'collection' in selected ? (
                        <Credit key={'credit-' + selected.id} item={selected} />
                      ) : selected.pack ? (
                        <p>本机导入 · 使用与分享前请确认图片授权。</p>
                      ) : (
                        <p>
                          {rights.author}
                          <br />
                          可商用、可再分发，{rights.attribution}。
                        </p>
                      )}
                    </div>
                    <Button
                      size="default"
                      variant="outline"
                      disabled={!library}
                      aria-pressed={favorite}
                      onClick={() =>
                        perform(async () => {
                          setLibrary(await setFavorite(selected.id, !favorite))
                          if (filter === 'favorites') returnFocus.current = 'search'
                        })
                      }
                    >
                      <Heart fill={favorite ? 'currentColor' : 'none'} />
                      {favorite ? '取消收藏' : '收藏素材'}
                    </Button>
                    <Button
                      variant="default"
                      size="default"
                      onClick={() =>
                        perform(async () => {
                          const reason = await insert(selected.id)
                          if (reason) setError(reason)
                          else close()
                        })
                      }
                    >
                      <Plus />
                      插入画布
                    </Button>
                  </>
                ) : (
                  <p>选择素材查看预览</p>
                )}
              </section>
            </div>
          ) : (
            <section className="ps-material-pack">
              {mode === 'create' ? (
                <>
                  <h3>新建本机素材包</h3>
                  <p>
                    选择一张或多张 PNG、JPEG、WebP、BMP 图片。最多 20 个包、100 张原图，合计 64
                    MiB。请另存备份，清除应用数据会移除本机素材。
                  </p>
                  <label>
                    素材包名称
                    <input
                      autoFocus
                      type="text"
                      value={name}
                      placeholder="例如：旅行手帐"
                      disabled={working}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={working}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    我有权使用将要导入的图片
                  </label>
                </>
              ) : (
                <>
                  <h3>删除「{pack?.name}」？</h3>
                  <p>将从本机移除整包图片及其收藏，无法撤销。已插入项目的图层会保留。</p>
                </>
              )}
              <div>
                <Button
                  autoFocus={mode === 'delete'}
                  size="default"
                  disabled={working}
                  variant="outline"
                  onClick={() => browse()}
                >
                  取消
                </Button>
                {mode === 'create' ? (
                  <Button
                    size="default"
                    variant="default"
                    disabled={working || !confirmed || !name.trim()}
                    onClick={create}
                  >
                    {working ? '正在导入…' : '选择图片并导入'}
                  </Button>
                ) : (
                  pack && (
                    <Button
                      size="default"
                      variant="default"
                      disabled={working}
                      onClick={() =>
                        perform(async () => {
                          setLibrary(await removePack(pack.id))
                          browse('all')
                        })
                      }
                    >
                      确认删除
                    </Button>
                  )
                )}
              </div>
            </section>
          )}
          {(error || warning) && <div role="alert">{error || warning}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
