import { useEffect, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import { BookOpen, Search, Star, Type, X } from 'lucide-react'
import { ensureFont, fonts, fontStack, weights } from '../fonts'
import type { TextData } from '../model'
import { Button } from './primitives'
import './fontLibrary.css'

type Font = (typeof fonts)[number]
type Props = {
  text: TextData
  busy: boolean
  change: (changes: Partial<TextData>) => void
}
const filters = ['全部', '收藏', '无衬线', '衬线', '手写', '展示', '等宽']
const favoriteKey = (name: string) => 'pixel-studio:font-star:' + name

function readFavorites() {
  try {
    return new Set(
      fonts.filter((f) => localStorage.getItem(favoriteKey(f.family)) === '1').map((f) => f.family),
    )
  } catch {
    return new Set<string>()
  }
}

function License({ font }: { font: Font }) {
  const [body, setBody] = useState('正在读取授权原文…')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/fonts/' + font.license, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const value = await response.text()
        if (!value.includes('SIL OPEN FONT LICENSE')) throw Error()
        if (!controller.signal.aborted) setBody(value)
      })
      .catch(() => {
        if (!controller.signal.aborted) setBody('无法读取授权原文，请检查安装文件。')
      })
    return () => controller.abort()
  }, [font])
  return (
    <div className="ps-font-license" tabIndex={0}>
      <strong>来源</strong>
      <p>{font.source}</p>
      <pre>{body}</pre>
    </div>
  )
}

function Specimen({ font, text, change, busy }: Props & { font: Font }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [showLicense, setShowLicense] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const choices = weights(font.family)
  const original = text.fontWeight ?? (text.bold ? 700 : 400)
  const [weight, setWeight] = useState(choices.includes(original) ? original : 400)
  useEffect(() => {
    let active = true
    ensureFont(font.family).then(
      () => {
        if (active) setStatus('ready')
      },
      () => {
        if (active) setStatus('failed')
      },
    )
    return () => {
      active = false
    }
  }, [font, attempt])
  const sample = text.content.trim() ? text.content : '像素工作室 Pixel Studio 0123'
  return (
    <div className="ps-font-specimen">
      <div className="ps-font-detail">
        <div>
          <h3>{font.label}</h3>
          <small>
            {font.family !== font.label && font.family + ' · '}
            {font.category}
          </small>
        </div>
        <label className="ps-field ps-text-select">
          <span>字重</span>
          <select
            aria-label="字重"
            value={weight}
            disabled={choices.length === 1}
            onChange={(e) => setWeight(Number(e.target.value))}
          >
            {choices.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {showLicense ? (
        <License font={font} />
      ) : (
        <div className="ps-font-sample">
          {status === 'ready' ? (
            <>
              <div
                aria-label="字体预览"
                tabIndex={0}
                style={{
                  fontFamily: fontStack(font.family),
                  fontWeight: weight,
                  fontStyle: text.italic ? 'italic' : 'normal',
                  textDecoration: text.underline ? 'underline' : 'none',
                  textAlign: text.align,
                }}
              >
                {sample.slice(0, 512)}
              </div>
              {sample.length > 512 && <small>仅预览开头部分，应用时保留全文。</small>}
            </>
          ) : status === 'failed' ? (
            <div role="alert">
              字体加载失败，请检查安装文件。
              <Button
                size="small"
                variant="outline"
                onClick={() => {
                  setStatus('loading')
                  setAttempt(attempt + 1)
                }}
              >
                重试
              </Button>
            </div>
          ) : (
            <span role="status">正在加载本机字体…</span>
          )}
        </div>
      )}
      <div className="ps-font-license-toggle">
        <small>SIL OFL 1.1</small>
        <Button
          size="small"
          aria-expanded={showLicense}
          onClick={() => setShowLicense(!showLicense)}
        >
          <BookOpen />
          {showLicense ? '返回预览' : '授权原文'}
        </Button>
      </div>
      <div className="ps-font-actions">
        <Dialog.Close asChild>
          <Button size="default" variant="outline">
            取消
          </Button>
        </Dialog.Close>
        <Dialog.Close asChild>
          <Button
            size="default"
            variant="default"
            disabled={busy || status !== 'ready'}
            onClick={() =>
              change({ fontFamily: font.family, fontWeight: weight, bold: weight >= 700 })
            }
          >
            应用字体
          </Button>
        </Dialog.Close>
      </div>
    </div>
  )
}

function Browser(props: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('全部')
  const [selected, setSelected] = useState(props.text.fontFamily)
  const [favorites, setFavorites] = useState(readFavorites)
  const [storageError, setStorageError] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const refresh = () => setFavorites(readFavorites())
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  function toggle(name: string) {
    try {
      if (favorites.has(name)) localStorage.removeItem(favoriteKey(name))
      else localStorage.setItem(favoriteKey(name), '1')
      setFavorites(readFavorites())
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }
  const term = query.trim().toLowerCase()
  const results = fonts.filter(
    (f) =>
      (filter === '全部' ||
        filter === f.category ||
        (filter === '收藏' && favorites.has(f.family))) &&
      (f.label + ' ' + f.family).toLowerCase().includes(term),
  )
  const font = results.find((f) => f.family === selected) ?? results[0]
  return (
    <Dialog.Content
      className="ps-font-library"
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        search.current?.focus()
      }}
    >
      <div className="ps-font-heading">
        <Dialog.Title>字体库</Dialog.Title>
        <Dialog.Description>内置 {fonts.length} 款字体 · 收藏保存在本机</Dialog.Description>
        <Dialog.Close asChild>
          <Button aria-label="关闭">
            <X />
          </Button>
        </Dialog.Close>
      </div>
      <div className="ps-font-toolbar">
        <label className="ps-field">
          <Search />
          <input
            ref={search}
            type="search"
            placeholder="搜索中文或英文名称"
            aria-label="搜索字体"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div role="group" aria-label="字体分类">
          {filters.map((value) => (
            <Button
              key={value}
              size="small"
              aria-pressed={value === filter}
              onClick={() => setFilter(value)}
            >
              {value}
            </Button>
          ))}
        </div>
      </div>
      {storageError && <p role="alert">无法保存收藏，请检查本机存储权限。</p>}
      {font ? (
        <div className="ps-font-columns">
          <div className="ps-font-list" key={filter + term}>
            {results.map((f) => {
              const star = favorites.has(f.family)
              return (
                <div key={f.family}>
                  <Button
                    size="default"
                    aria-label={f.family}
                    aria-pressed={f === font}
                    onClick={() => setSelected(f.family)}
                  >
                    <span>{f.label}</span>
                    <small>{f.category}</small>
                  </Button>
                  <Button
                    aria-label={(star ? '取消收藏 ' : '收藏 ') + f.family}
                    aria-pressed={star}
                    onClick={() => toggle(f.family)}
                  >
                    <Star fill={star ? 'currentColor' : 'none'} />
                  </Button>
                </div>
              )
            })}
          </div>
          <Specimen key={font.family} font={font} {...props} />
        </div>
      ) : (
        <div className="ps-font-empty">
          <p>
            {filter === '收藏' && !favorites.size
              ? '还没有收藏。在字体旁点击星标即可收藏。'
              : '没有匹配的字体。'}
          </p>
          <Button
            size="small"
            variant="outline"
            onClick={() => {
              setQuery('')
              setFilter('全部')
            }}
          >
            查看全部
          </Button>
          <Dialog.Close asChild>
            <Button size="small">取消</Button>
          </Dialog.Close>
        </div>
      )}
    </Dialog.Content>
  )
}

export function FontLibrary(props: Props) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="default" className="ps-font-trigger">
          <Type />
          字体库
          <small aria-hidden="true">
            {props.text.fontFamily} · {props.text.fontWeight ?? (props.text.bold ? 700 : 400)}
          </small>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Browser {...props} />
      </Dialog.Portal>
    </Dialog.Root>
  )
}
