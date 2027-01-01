import { useId, useMemo, useState } from 'react'
import { Dialog } from 'radix-ui'
import { resolveRedaction } from '../core/references'
import { useEditor } from '../core/store'
import { defaultQuality, exportFormats, formats } from '../export/formats'
import { exportError } from '../export/geometry'
import { exportSelection, hiddenCoverError } from '../export/selection'
import type { Actions, ExportFit, ExportFormat, ExportOptions, ExportRegion } from '../model'
import { Button } from './primitives'
import { RegionPreview } from './RegionPreview'
import { resolutions } from './resolutions'

type Axis = 'width' | 'height'
type Output = (
  | { scale: number }
  | { resolution: (typeof resolutions)[number] }
  | { size: Record<Axis, string>; axis: Axis }
) & { fit?: ExportFit }

// Only transient form values. No asset references, project data or persistence.
export interface ExportDraft {
  scope: 'board' | 'area' | 'selection'
  area: Record<keyof ExportRegion, string>
  output: Output
  format: ExportFormat
  quality: string
}

const fits = [
  ['stretch', '拉伸'],
  ['contain', '透明留边'],
  ['cover', '居中裁切'],
] as const

function inputNumber(text: string) {
  return text.trim() ? Number(text) : NaN
}

function pixels(value: number) {
  return Number.isFinite(value) && value > 0 ? String(Math.max(1, Math.round(value))) : ''
}

// Always derive linked dimensions from the source to avoid compounding rounding errors.
function outputSize(source: Pick<ExportRegion, Axis>, output: Output) {
  if ('scale' in output) {
    return {
      width: pixels(source.width * output.scale),
      height: pixels(source.height * output.scale),
    }
  }
  if ('resolution' in output) {
    const [, w, h] = output.resolution
    return { width: String(w), height: String(h) }
  }
  const { size, axis, fit } = output
  const value = inputNumber(size[axis])
  if (fit || !Number.isInteger(value) || value <= 0) return size
  const other = axis === 'width' ? 'height' : 'width'
  return { ...size, [other]: pixels((value * source[other]) / source[axis]) }
}

function field(
  label: string,
  value: string,
  change: (text: string) => void,
  min = 1,
  max?: number,
  unit = 'px',
) {
  return (
    <label className="ps-field">
      <span>{label}</span>
      <input
        type="number"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={1}
        required
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => change(event.currentTarget.value)}
      />
      <small>{unit}</small>
    </label>
  )
}

function fields({ x, y, width, height }: ExportRegion) {
  return { x: String(x), y: String(y), width: String(width), height: String(height) }
}
export function ExportDialog({
  disabled,
  exportImage,
  copyImage,
  entry,
  initial,
  remembered,
  remember,
  retry,
  close,
}: Pick<Actions, 'exportImage' | 'copyImage'> & {
  disabled: boolean
  entry: ExportFormat
  remembered?: ExportRegion
  remember: (region: ExportRegion) => void
  initial?: ExportDraft
  retry: (draft: ExportDraft) => void
  close: () => void
}) {
  const board = useEditor((s) => s.project)
  const ids = useEditor((s) => s.selectedIds)
  const child = ids.length === 1 && !!resolveRedaction(board.layers, ids[0])
  const selection = useMemo(() => (child ? null : exportSelection(board, ids)), [board, ids, child])
  const [scope, setScope] = useState<ExportDraft['scope']>(initial?.scope ?? 'board')
  const partial = scope === 'area'
  const selected = scope === 'selection'
  const [area, setArea] = useState(
    initial?.area ??
      fields(
        remembered && !exportError(board, { width: 1, height: 1, region: remembered })
          ? remembered
          : { x: 0, y: 0, width: board.width, height: board.height },
      ),
  )
  const [output, setOutput] = useState<Output>(initial?.output ?? { scale: 1 })
  const [format, setFormat] = useState<ExportFormat>(entry)
  const [quality, setQuality] = useState(initial?.quality ?? String(defaultQuality))
  const copyHintId = useId()
  const region = partial
    ? {
        x: inputNumber(area.x),
        y: inputNumber(area.y),
        width: inputNumber(area.width),
        height: inputNumber(area.height),
      }
    : undefined
  const source = (selected ? selection?.region : region) ?? board
  const size = outputSize(source, output)
  const width = inputNumber(size.width)
  const height = inputNumber(size.height)
  const mismatch =
    'resolution' in output &&
    source.width > 0 &&
    source.height > 0 &&
    width * source.height !== height * source.width
  const fit = output.fit ?? (mismatch ? 'contain' : undefined)
  const pngOptions: ExportOptions = {
    format: 'png',
    width,
    height,
    region,
    fit,
    selectedIds: selected ? ids : undefined,
  }
  const options =
    format === 'png' ? pngOptions : { ...pngOptions, format, quality: inputNumber(quality) }
  const copyError =
    selected && !selection
      ? '画板内没有可导出的选中对象'
      : (hiddenCoverError(selected ? selection!.layers : board.layers) ??
        exportError(board, pngOptions))
  const error = copyError ?? (format === 'png' ? null : exportError(board, options))

  async function submit(copy: boolean) {
    if (disabled || (copy ? copyError : error)) return
    close()
    const saved = await (copy ? copyImage(pngOptions) : exportImage(options))
    const editor = useEditor.getState()
    if (saved && region) remember(region)
    if (!saved && editor.project === board && editor.selectedIds === ids) {
      retry({ scope, area, output, format, quality })
    }
  }

  function areaField(key: keyof ExportRegion, label: string, min: number, max: number) {
    return field(label, area[key], (text) => setArea({ ...area, [key]: text }), min, max)
  }

  function dimension(axis: Axis, label: string) {
    return field(label, size[axis], (text) =>
      setOutput({ axis, size: { ...size, [axis]: text }, fit }),
    )
  }

  function lock(checked: boolean) {
    if ('axis' in output) {
      setOutput({ size, axis: output.axis, fit: checked ? undefined : 'stretch' })
    } else if (checked && 'resolution' in output) {
      setOutput({ size, axis: 'width' })
    } else {
      setOutput({ ...output, fit: checked ? undefined : 'stretch' })
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content className="ps-export">
          <div className="ps-export-title">
            <Dialog.Title>图片导出设置</Dialog.Title>
            <Dialog.Description>
              画板 {board.width} × {board.height} px ·{' '}
              {partial ? '画板左上角坐标为 (0, 0)' : '导出不改变画板尺寸'}
            </Dialog.Description>
          </div>
          {region && !hiddenCoverError(board.layers) && (
            <RegionPreview
              board={board}
              region={region}
              change={(value) => setArea(fields(value))}
            />
          )}
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              void submit(false)
            }}
          >
            <div className="ps-tabs" role="group" aria-label="导出范围">
              <Button
                size="small"
                aria-pressed={scope === 'board'}
                onClick={() => setScope('board')}
              >
                整个画板
              </Button>
              <Button size="small" aria-pressed={partial} onClick={() => setScope('area')}>
                指定区域
              </Button>
              <Button
                size="small"
                aria-pressed={selected}
                disabled={!selection}
                title={
                  child
                    ? '请先选择打码层的来源图片'
                    : selection
                      ? '仅导出画板内的选中图层'
                      : '请先选择画板内的可见图层'
                }
                onClick={() => setScope('selection')}
              >
                选中对象
              </Button>
            </div>
            {child && <p>打码层不能单独导出。请返回来源图片，再选择「选中对象」。</p>}
            {selected && selection && (
              <p>
                {selection.layers.length} 个图层 · 画板内 {selection.region.width} ×{' '}
                {selection.region.height} px
                <br />
                只保留选中图层。请检查遮挡敏感信息的图层是否已选中。
              </p>
            )}
            {partial && (
              <>
                <div className="ps-fields">
                  {areaField('x', '区域 X', 0, board.width - 1)}
                  {areaField('y', '区域 Y', 0, board.height - 1)}
                </div>
                <div className="ps-fields">
                  {areaField('width', '区域宽度', 1, board.width)}
                  {areaField('height', '区域高度', 1, board.height)}
                </div>
              </>
            )}
            <div className="ps-export-heading">
              <strong aria-live="polite" aria-atomic="true">
                输出尺寸{!copyError && ` ${width} × ${height} px`}
              </strong>
              <label className="ps-text-toggle">
                <input
                  type="checkbox"
                  checked={!fit}
                  onChange={(event) => lock(event.target.checked)}
                />
                保持比例
              </label>
            </div>
            <div className="ps-export-presets">
              <div className="ps-tabs" role="group" aria-label="导出倍率">
                {[0.5, 1, 2, 4].map((scale) => (
                  <Button
                    key={scale}
                    size="small"
                    aria-pressed={'scale' in output && output.scale === scale}
                    onClick={() => setOutput({ scale })}
                  >
                    {scale}×
                  </Button>
                ))}
              </div>
              <div className="ps-tabs" role="group" aria-label="常用分辨率">
                {resolutions.map((resolution) => (
                  <Button
                    key={resolution[0]}
                    size="small"
                    title={`${resolution[1]} × ${resolution[2]} px`}
                    aria-pressed={'resolution' in output && output.resolution === resolution}
                    onClick={() => setOutput({ resolution })}
                  >
                    {resolution[0]}
                  </Button>
                ))}
              </div>
            </div>
            <div className="ps-fields">
              {dimension('width', '导出宽度')}
              {dimension('height', '导出高度')}
            </div>
            {fit && (
              <div className="ps-tabs" role="group" aria-label="适配方式">
                {fits.map(([mode, label]) => (
                  <Button
                    key={mode}
                    size="small"
                    aria-pressed={fit === mode}
                    onClick={() => setOutput({ ...output, fit: mode })}
                  >
                    {mode === 'contain' && format === 'jpeg' ? '白色留边' : label}
                  </Button>
                ))}
              </div>
            )}
            <div className="ps-export-heading">
              <strong>导出格式</strong>
              <small aria-live="polite">
                {format === 'jpeg' ? 'JPEG 使用白底，透明区域和留边均为白色。' : '保留透明背景。'}
              </small>
            </div>
            <div className="ps-tabs" role="group" aria-label="导出格式">
              {formats.map((value) => (
                <Button
                  key={value}
                  size="small"
                  aria-pressed={format === value}
                  onClick={() => setFormat(value)}
                >
                  {exportFormats[value].name}
                </Button>
              ))}
            </div>
            {format !== 'png' && (
              <div className="ps-fields ps-export-quality">
                {field('压缩质量', quality, setQuality, 1, 100, '%')}
                <input
                  type="range"
                  aria-label="压缩质量滑块"
                  min={1}
                  max={100}
                  step={1}
                  value={quality || defaultQuality}
                  onChange={(event) => setQuality(event.currentTarget.value)}
                  // A range input already clamps invalid text. Re-selecting that endpoint
                  // doesn't fire a change event, but should still fix the numeric field.
                  onClick={(event) => setQuality(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Home') setQuality(event.currentTarget.min)
                    if (event.key === 'End') setQuality(event.currentTarget.max)
                  }}
                />
              </div>
            )}
            {error && (
              <div className="ps-error" role="alert">
                {error}
              </div>
            )}
            <p id={copyHintId}>
              按当前范围、尺寸和适配方式复制透明 PNG，忽略压缩质量和 JPEG 白底。
            </p>
            <div className="ps-fields">
              <Button size="default" variant="outline" onClick={close}>
                取消
              </Button>
              <Button
                size="default"
                variant="outline"
                disabled={disabled || !!copyError}
                aria-describedby={copyHintId}
                onClick={() => void submit(true)}
              >
                复制为 PNG
              </Button>
              <Button size="default" type="submit" variant="default" disabled={disabled || !!error}>
                确认导出
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
