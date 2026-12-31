import { useState, type FormEvent } from 'react'
import { ChevronDown, ChevronUp, Heart, LayoutGrid, Pentagon, Star, Type } from 'lucide-react'
import { contourPoints } from '../core/contour'
import { useEditor } from '../core/store'
import type { CollageOptions } from '../model'
import { Button } from './primitives'
import { CustomContour } from './CustomContour'

const layouts = [
  ['horizontal', '横向等高'],
  ['vertical', '纵向等宽'],
  ['grid', '网格'],
  ['nine', '九宫格'],
  ['heart', '爱心轮廓', Heart],
  ['star', '星形轮廓', Star],
  ['glyph', '字符轮廓', Type],
  ['custom', '自定义轮廓', Pentagon],
] as const

type ContourMode = Parameters<typeof contourPoints>[0]
type Points = NonNullable<CollageOptions['vertices']>

function preview(mode: ContourMode, count: number, glyph: string, vertices: Points) {
  try {
    return { points: contourPoints(mode, count, { glyph, vertices }) }
  } catch (err) {
    if (mode === 'heart' || mode === 'star') {
      const minimum = mode === 'heart' ? 8 : 10
      if (count < minimum)
        return {
          error: `${mode === 'heart' ? '爱心' : '星形'}轮廓至少需 ${minimum} 张图片，已选 ${count} 张。`,
        }
    }
    return { error: err instanceof Error ? err.message : '请检查轮廓和所选图片数量。' }
  }
}

function ContourPreview({ mode, points }: { mode: ContourMode; points: Points }) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const height = Math.max(...ys) - top
  return (
    <svg
      role="img"
      aria-label={layouts.find(([key]) => key === mode)?.[1] + '点位预览'}
      width="100%"
      height="100"
      viewBox={`${left - 0.5} ${top - 0.5} ${width + 1} ${height + 1}`}
      fill="var(--accent)"
    >
      {(mode === 'heart' || mode === 'star') && (
        <polygon
          points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
          fillOpacity="0.08"
          stroke="var(--accent)"
          strokeOpacity="0.36"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {points.map(({ x, y }, index) => (
        <circle key={index} cx={x} cy={y} r={0.29} />
      ))}
    </svg>
  )
}

export function CollagePanel({
  allSelected,
  selectionKey,
}: {
  allSelected: boolean
  selectionKey: string
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<CollageOptions['mode']>('grid')
  const count = useEditor((state) => state.selectedIds.length)
  const [glyph, setGlyph] = useState('8')
  const [vertices, setVertices] = useState<Points>([])
  const contour =
    mode === 'heart' || mode === 'star' || mode === 'custom' || mode === 'glyph' ? mode : null
  const result = open && contour ? preview(contour, count, glyph, vertices) : null
  const [fitBoardPreference, setFitBoard] = useState<boolean | null>(null)
  const fitBoard = fitBoardPreference ?? allSelected
  const [unifyDecoration, setUnifyDecoration] = useState(false)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const error = failure?.key === selectionKey ? failure.message : null
  const sizeLabel =
    mode === 'horizontal' ? '统一高度' : mode === 'vertical' ? '统一宽度' : '旋转后外框长边'

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!open || result?.error) return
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
        ...(mode === 'glyph' && { glyph }),
        ...(mode === 'custom' && { vertices }),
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
          {layouts.map(([key, label, Icon]) => (
            <Button
              key={key}
              size="small"
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key)
                setFailure(null)
              }}
            >
              {Icon && <Icon aria-hidden />}
              {label}
            </Button>
          ))}
        </div>
        {mode === 'glyph' && (
          <label className="ps-field ps-text-select">
            <span>轮廓字符</span>
            <select
              aria-label="轮廓字符"
              value={glyph}
              onChange={(event) => setGlyph(event.target.value.toUpperCase())}
            >
              {Array.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', (value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        )}
        {mode === 'custom' && (
          <CustomContour
            vertices={vertices}
            onChange={(next) => {
              setVertices(next)
              setFailure(null)
            }}
          />
        )}
        {contour && result && (
          <>
            {result.points && <ContourPreview mode={contour} points={result.points} />}
            <small role="status" style={result.error ? { color: 'var(--danger)' } : undefined}>
              {result.error ?? `已选 ${count} 张图片。`}
            </small>
            <small>
              {mode === 'custom'
                ? '用「撤回上点」修改轮廓。Ctrl+Z 会撤销文档操作。'
                : mode === 'glyph' && count < 20
                  ? '照片较少时笔画可能不清晰，建议使用至少 20 张。'
                  : '图片沿轮廓排布，每张仍可独立编辑。'}
            </small>
          </>
        )}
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
        <Button size="default" variant="default" type="submit" disabled={Boolean(result?.error)}>
          应用拼图
        </Button>
      </form>
    </div>
  )
}
