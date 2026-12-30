import { useState } from 'react'
import { BookMarked, Trash2 } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { artRecipes } from '../core/artRecipe'
import type { ArtRecipe } from '../model'
import {
  displayName,
  presetLimit,
  presetNameLimit,
  readArtPresets,
  visibleName,
  writeArtPresets,
} from './artPresets'
import { Button } from './primitives'

type Confirmation = { action: '覆盖' | '删除'; name: string } | { action: '重置' }

export function ArtPresetDialog({
  recipe,
  load,
}: {
  recipe: ArtRecipe | null
  load: (recipe: ArtRecipe) => void
}) {
  const [library, setLibrary] = useState<ReturnType<typeof readArtPresets> | null>(null)
  const [input, setInput] = useState('')
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [writing, setWriting] = useState(false)
  const [focusDelete, setFocusDelete] = useState('')
  const items = library?.status === 'ok' ? library.items : []
  const name = input.trim().replace(/\s+/gu, ' ')
  const exists = items.some((item) => item.name === name)
  const full = !exists && items.length >= presetLimit

  function changeOpen(open: boolean) {
    if (writing) return
    setLibrary(open ? readArtPresets() : null)
    setFocusDelete('')
    setConfirm(null)
    setMessage('')
    setError('')
  }

  function cancelConfirmation() {
    setFocusDelete(confirm?.action === '删除' ? confirm.name : '')
    setConfirm(null)
  }

  async function update(action: '保存' | Confirmation['action'], target: string) {
    if (!library || writing) return
    const next = items.filter((item) => item.name !== target)
    if (action === '保存' || action === '覆盖') {
      if (!recipe) return
      next.unshift({ name: target, recipe })
    }
    setWriting(true)
    setMessage('')
    try {
      setLibrary(await writeArtPresets(library, next))
      setError('')
      setMessage(action === '重置' ? '已重置本机风格。' : `已${action}「${displayName(target)}」。`)
      const index = items.findIndex((item) => item.name === target)
      setFocusDelete(action === '删除' ? ((next[index] ?? next[index - 1])?.name ?? '') : '')
      if (target === name && action === '删除') setInput('')
    } catch (error) {
      setError(error instanceof Error ? error.message : '无法保存风格。')
      setFocusDelete(action === '删除' ? target : '')
    } finally {
      setConfirm(null)
      setWriting(false)
    }
  }

  return (
    <Dialog.Root open={!!library} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>
        <Button size="small" variant="outline">
          <BookMarked />
          我的风格
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content
          className="ps-style-picker ps-art-library"
          aria-busy={writing}
          inert={writing}
          onEscapeKeyDown={(event) => {
            if (writing) event.preventDefault()
            else if (confirm) {
              event.preventDefault()
              cancelConfirmation()
            }
          }}
        >
          <Dialog.Title>我的风格</Dialog.Title>
          <Dialog.Description>
            只在本机保存拼贴参数。载入后可调整，点击「应用风格」才会修改图片。
          </Dialog.Description>
          {confirm ? (
            <>
              <div role="alert">
                {confirm.action === '重置' ? (
                  '清空本机所有自定义风格？'
                ) : (
                  <>
                    确认{confirm.action}「<bdi>{displayName(confirm.name)}</bdi>」？
                  </>
                )}
                此操作无法撤销。
              </div>
              <div className="ps-style-actions">
                <Button size="small" variant="outline" autoFocus onClick={cancelConfirmation}>
                  取消
                </Button>
                <Button
                  size="small"
                  variant="default"
                  onClick={() =>
                    update(confirm.action, confirm.action === '重置' ? '' : confirm.name)
                  }
                >
                  确认{confirm.action}
                </Button>
              </div>
            </>
          ) : (
            <>
              {library?.status === 'ok' && (
                <>
                  <div className="ps-fields">
                    <label className="ps-field">
                      <input
                        type="text"
                        autoFocus={!focusDelete}
                        aria-label="风格名称"
                        placeholder={`风格名称（最多 ${presetNameLimit} 字）`}
                        maxLength={presetNameLimit}
                        value={input}
                        onChange={(event) => {
                          setInput(event.currentTarget.value)
                          setMessage('')
                          setError('')
                        }}
                      />
                    </label>
                    <Button
                      variant="default"
                      size="small"
                      disabled={!recipe || !visibleName(name) || full}
                      onClick={() =>
                        exists ? setConfirm({ action: '覆盖', name }) : update('保存', name)
                      }
                    >
                      保存当前风格
                    </Button>
                  </div>
                  {!recipe && <div role="alert">请先修正拼贴参数，或载入已保存的风格。</div>}
                  {name && !visibleName(name) && (
                    <div role="alert">请使用可见的风格名称，移除隐藏字符。</div>
                  )}
                  {full && (
                    <div role="alert">已保存 {presetLimit} 个风格，请删除或覆盖后再保存。</div>
                  )}
                  <div className="ps-art-saved">
                    {items.map(({ name, recipe }) => (
                      <div key={name}>
                        <Button
                          size="default"
                          aria-label={`载入风格 ${displayName(name)}`}
                          onClick={() => {
                            load(recipe)
                            setInput(visibleName(name) ? name : '')
                            changeOpen(false)
                          }}
                        >
                          <i aria-hidden style={{ backgroundColor: recipe.color }} />
                          <bdi>{displayName(name)}</bdi>
                          <small>
                            {artRecipes.find((r) => r.recipe.frame === recipe.frame)?.name}
                          </small>
                        </Button>
                        <Button
                          autoFocus={focusDelete === name}
                          aria-label={`删除风格 ${displayName(name)}`}
                          onClick={() => setConfirm({ action: '删除', name })}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {library?.status === 'invalid' && (
                <div role="alert">本机风格数据损坏，原记录已保留。重置将清空所有自定义风格。</div>
              )}
              {library?.status === 'unavailable' && (
                <div role="alert">无法读取本机风格，请检查存储权限。仍可使用内置风格。</div>
              )}
              {error && <div role="alert">{error}</div>}
              <div className="ps-style-actions">
                <span role="status">{message}</span>
                {library?.status === 'invalid' && (
                  <Button size="small" autoFocus onClick={() => setConfirm({ action: '重置' })}>
                    重置本机风格
                  </Button>
                )}
                <Dialog.Close asChild>
                  <Button size="small" variant="outline">
                    关闭
                  </Button>
                </Dialog.Close>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
