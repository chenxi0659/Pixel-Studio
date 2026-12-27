import { useState, type FormEvent } from 'react'
import { ChevronDown, ChevronUp, LayoutGrid } from 'lucide-react'
import { useEditor } from '../core/store'
import type { CollageOptions } from '../model'
import { Button } from './primitives'

const layouts = [
  ['horizontal', '横向等高'],
  ['vertical', '纵向等宽'],
  ['grid', '网格'],
  ['nine', '九宫格'],
] as const

export function CollagePanel({
  allSelected,
  selectionKey,
}: {
  allSelected: boolean
  selectionKey: string
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<CollageOptions['mode']>('grid')
  const [fitBoardPreference, setFitBoard] = useState<boolean | null>(null)
  const fitBoard = fitBoardPreference ?? allSelected
  const [unifyDecoration, setUnifyDecoration] = useState(false)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const error = failure?.key === selectionKey ? failure.message : null
  const sizeLabel =
    mode === 'horizontal' ? '统一高度' : mode === 'vertical' ? '统一宽度' : '图片长边'

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.checkValidity()) {
      setFailure({
        key: selectionKey,
        message: '尺寸需为 32–2048 的整数，间距和留白需为 0–512 的整数。',
      })
      return
    }
    const fields = new FormData(form)
    try {
      useEditor.getState().applyCollage({
        mode,
        size: Number(fields.get('size')),
        gap: Number(fields.get('gap')),
        margin: Number(fields.get('margin')),
        fitBoard,
        unifyDecoration,
      })
      setFailure(null)
    } catch (err) {
      setFailure({
        key: selectionKey,
        message: err instanceof Error ? err.message : '无法应用拼图，请检查尺寸和所选图片。',
      })
    }
  }

  return (
    <div className="ps-collage">
      <Button size="small" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        <LayoutGrid />
        自动拼图{open ? <ChevronUp /> : <ChevronDown />}
      </Button>
      <form
        hidden={!open}
        noValidate
        onKeyDown={(event) => {
          // Enter confirms a field, only the explicit submit applies the layout.
          const input = event.target
          if (event.key === 'Enter' && input instanceof HTMLInputElement) {
            event.preventDefault()
            input.blur()
          }
        }}
        onSubmit={apply}
        onChange={() => setFailure(null)}
      >
        <div className="ps-tabs" role="group" aria-label="拼图布局">
          {layouts.map(([key, label]) => (
            <Button
              key={key}
              size="small"
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key)
                setFailure(null)
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        {mode === 'nine' && <small>固定 3 × 3，最多 9 张，空格保留。</small>}
        {(mode === 'grid' || mode === 'nine') && <small>图片等比缩放，格子为装饰预留空间。</small>}
        <div className="ps-fields">
          <label className="ps-field">
            <span>{sizeLabel}</span>
            <input
              type="number"
              aria-label="拼图尺寸"
              name="size"
              defaultValue={240}
              min={32}
              max={2048}
              required
            />
            <small>px</small>
          </label>
        </div>
        <div className="ps-fields">
          <label className="ps-field">
            <span>间距</span>
            <input
              type="number"
              aria-label="拼图间距"
              name="gap"
              defaultValue={16}
              min={0}
              max={512}
              required
            />
            <small>px</small>
          </label>
          <label className="ps-field">
            <span>留白</span>
            <input
              type="number"
              aria-label="拼图留白"
              name="margin"
              defaultValue={24}
              min={0}
              max={512}
              required
            />
            <small>px</small>
          </label>
        </div>
        <label className="ps-text-toggle">
          <input
            type="checkbox"
            checked={fitBoard}
            onChange={(event) => setFitBoard(event.target.checked)}
          />
          画布适应拼图
        </label>
        {!allSelected && <small>调整画布可能使其他图层超出导出范围。</small>}
        <label className="ps-text-toggle">
          <input
            type="checkbox"
            checked={unifyDecoration}
            onChange={(event) => setUnifyDecoration(event.target.checked)}
          />
          统一圆角、描边和阴影
        </label>
        <small>按图层从底到顶排列{unifyDecoration ? '，装饰沿用所选最底层图片的设置' : ''}。</small>
        {error && (
          <div className="ps-error" role="alert">
            {error}
          </div>
        )}
        <Button size="default" variant="default" type="submit">
          应用拼图
        </Button>
      </form>
    </div>
  )
}
