import { useState } from 'react'
import { Dialog } from 'radix-ui'
import { checkSize, useEditor } from '../core/store'
import type { Actions } from '../model'
import { Button } from './primitives'

type Axis = 'width' | 'height'

function pixels(value: number) {
  return Math.max(1, Math.round(value))
}

function sizeError(width: number, height: number) {
  try {
    checkSize(width, height)
    return null
  } catch (error) {
    return error instanceof Error ? error.message : '请检查导出尺寸'
  }
}

export function PngExportDialog({
  disabled,
  exportPngSized,
  close,
}: Pick<Actions, 'exportPngSized'> & {
  disabled: boolean
  close: () => void
}) {
  const board = useEditor((s) => s.project)
  const [locked, setLocked] = useState(true)
  const [preset, setPreset] = useState<number | null>(1)
  const [axis, setAxis] = useState<Axis>('width')
  const [size, setSize] = useState({ width: String(board.width), height: String(board.height) })
  const width = Number(size.width)
  const height = Number(size.height)
  const error = sizeError(width, height)

  function edit(key: Axis, text: string, link = locked) {
    const other = key === 'width' ? 'height' : 'width'
    const value = Number(text)
    const next = { ...size, [key]: text }
    if (link && Number.isInteger(value) && value > 0) {
      next[other] = String(pixels((value * board[other]) / board[key]))
    }
    setPreset(null)
    setAxis(key)
    setSize(next)
  }

  function dimension(key: Axis, label: string) {
    return (
      <label className="ps-field">
        <span>{label}</span>
        <input
          type="number"
          aria-label={'导出' + label}
          value={size[key]}
          min={1}
          max={8192}
          step={1}
          required
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => edit(key, event.currentTarget.value)}
        />
        <small>px</small>
      </label>
    )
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
        <Dialog.Content className="ps-png-export">
          <Dialog.Title>PNG 导出设置</Dialog.Title>
          <Dialog.Description>
            画布 {board.width} × {board.height} px · 导出不改变画布尺寸
          </Dialog.Description>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              if (error || disabled) return
              close()
              exportPngSized(width, height)
            }}
          >
            <div className="ps-tabs" role="group" aria-label="导出倍率">
              {[0.5, 1, 2, 4].map((scale) => {
                const w = pixels(board.width * scale)
                const h = pixels(board.height * scale)
                return (
                  <Button
                    key={scale}
                    size="small"
                    aria-pressed={preset === scale}
                    onClick={() => {
                      setPreset(scale)
                      setSize({ width: String(w), height: String(h) })
                    }}
                  >
                    {scale}×
                  </Button>
                )
              })}
            </div>
            <div className="ps-fields">
              {dimension('width', '宽度')}
              {dimension('height', '高度')}
            </div>
            <label className="ps-text-toggle">
              <input
                type="checkbox"
                checked={locked}
                onChange={(event) => {
                  const link = event.target.checked
                  setLocked(link)
                  if (link && preset === null) edit(axis, size[axis], true)
                }}
              />
              保持比例
            </label>
            {error ? (
              <div className="ps-error" role="alert">
                {error}
              </div>
            ) : (
              <p aria-live="polite">
                输出尺寸{' '}
                <strong>
                  {width} × {height} px
                </strong>
              </p>
            )}
            <div className="ps-fields">
              <Button size="default" variant="outline" onClick={close}>
                取消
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
