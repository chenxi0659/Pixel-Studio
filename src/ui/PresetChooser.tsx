import { useState } from 'react'
import { Dialog } from 'radix-ui'
import { LayoutDashboard } from 'lucide-react'
import { createPresetDraft } from '../core/preset'
import { changePreset } from '../core/presetEdit'
import { presetLayouts, type PresetLayout } from '../core/presetLayouts'
import { previewReflow } from '../core/presetReflow'
import { useEditor } from '../core/store'
import type { Layer, PresetCountChange, PresetEdit } from '../model'
import { Button } from './primitives'
import { PresetThumbnail } from './PresetThumbnail'
import './preset.css'

type Props =
  | { selected: Layer[]; edit?: never; change?: never }
  | { edit: PresetEdit; selected?: never; change?: PresetCountChange }

function imageCount({ selected, edit, change }: Props) {
  if (!edit) return selected.length
  const count = edit.parent.preset.windows.length
  return change ? count + change.addLayerIds.length - change.removeWindowIds.length : count
}

function choices(props: Props, layers: Layer[], width: number, height: number, gap: number) {
  try {
    const layouts = presetLayouts(imageCount(props), width, height, gap)
    return {
      items: layouts.map((layout) => {
        // A valid partition can still make an extreme crop impossible to restore.
        try {
          if (props.change) previewReflow(layers, props.edit, props.change, layout.slots)
          else if (props.edit)
            changePreset(layers, props.edit, { kind: 'layout', slots: layout.slots })
          else createPresetDraft(props.selected, layout.slots)
          return { layout, reason: '' }
        } catch (error) {
          return { layout, reason: error instanceof Error ? error.message : '无法铺满窗口' }
        }
      }),
      error: '',
    }
  } catch (error) {
    return { items: [], error: error instanceof Error ? error.message : '无法生成预设布局' }
  }
}

export function Layouts(props: Props & { close: () => void; back?: () => void }) {
  const { edit, change, close, back } = props
  const board = useEditor((s) => s.project)
  const [gap, setGap] = useState('0')
  const [failure, setFailure] = useState('')
  const frame = edit?.parent.preset.backgroundFrame
  // Relayout uses the original local extent, even after the board or windows have changed.
  const width = frame ? Math.round(frame.right - frame.left) : board.width
  const height = frame ? Math.round(frame.bottom - frame.top) : board.height
  const count = imageCount(props)
  const { items, error } = choices(props, board.layers, width, height, gap ? Number(gap) : NaN)
  const available = items.filter((item) => !item.reason).length

  function choose({ slots }: PresetLayout) {
    const state = useEditor.getState()
    if (state.presetGesture) return
    const ok = change
      ? state.beginPresetReflow(change, slots)
      : edit
        ? state.updatePreset({ kind: 'layout', slots })
        : state.beginPreset(slots)
    if (ok) close()
    else setFailure('布局未生效，请检查当前选择、图片尺寸和项目容量。')
  }

  return (
    <>
      <div className="ps-preset-dialog-head">
        <Dialog.Title>{change ? '选择重排布局' : edit ? '更换布局' : '快速拼图'}</Dialog.Title>
        {back && (
          <Button size="small" variant="outline" onClick={back}>
            返回选图
          </Button>
        )}
        <Dialog.Close asChild>
          <Button size="small" variant="outline">
            取消
          </Button>
        </Dialog.Close>
      </div>
      <Dialog.Description>
        {count} 张图片 · {width} × {height} px。
        {change ? (
          <>
            {change.removeWindowIds.length
              ? `移出的 ${change.removeWindowIds.length} 张图片将作为普通图层保留在预设下方。`
              : `选中的 ${change.addLayerIds.length} 张普通图片将移入预设。`}
            选择布局预览重排效果，确认后应用。
          </>
        ) : edit ? (
          `选择布局后将重排窗口并重新铺满图片。${edit.mode === 'edit' ? '修改可撤销。' : ''}`
        ) : (
          '按图层从底到顶分配图片。选择布局进入预览，确认后应用。'
        )}
      </Dialog.Description>
      <div className="ps-preset-gap">
        <label className="ps-field">
          <span>间距</span>
          <input
            type="number"
            aria-label="预设间距"
            autoFocus={!!change}
            min={0}
            max={512}
            step={1}
            required
            value={gap}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setGap(event.currentTarget.value)
              setFailure('')
            }}
          />
          <small>px</small>
        </label>
        <span role="status">
          {available} / {items.length} 款可用
        </span>
      </div>
      {(error || failure) && (
        <div role="alert" className="ps-error">
          {error || failure}
        </div>
      )}
      <div className="ps-preset-grid">
        {items.map(({ layout, reason }) => (
          <button
            key={layout.id}
            type="button"
            data-preset-layout={layout.id}
            disabled={!!reason}
            aria-label={layout.name}
            aria-description={reason || undefined}
            onClick={() => choose(layout)}
          >
            <span aria-hidden="true">
              <PresetThumbnail layout={layout} width={width} height={height} />
            </span>
            {layout.name}
            {reason && <small>不可用：{reason}</small>}
          </button>
        ))}
      </div>
    </>
  )
}

function LayoutDialog({ close, ...props }: Props & { close: () => void }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="ps-overlay" />
      <Dialog.Content className="ps-preset-dialog">
        <Layouts {...props} close={close} />
      </Dialog.Content>
    </Dialog.Portal>
  )
}

/** The startup import creates a fresh document containing exactly the selected photos. */
export function StartupLayouts({ close }: { close: () => void }) {
  const selected = useEditor((state) => state.project.layers)
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <LayoutDialog selected={selected} close={close} />
    </Dialog.Root>
  )
}

export function PresetChooser(props: Props) {
  const [open, setOpen] = useState(false)
  const selecting = useEditor((s) => s.tool === 'select' || s.tool === 'hand')
  const disabled = props.edit
    ? props.edit.parent.preset.windows.some(({ image }) => image.locked || !image.visible)
    : !selecting
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button
          className="ps-preset-choose"
          size="small"
          variant={props.edit ? 'outline' : 'default'}
          disabled={disabled}
        >
          <LayoutDashboard />
          {props.edit ? '更换布局' : '快速拼图'}
        </Button>
      </Dialog.Trigger>
      <LayoutDialog {...props} close={() => setOpen(false)} />
    </Dialog.Root>
  )
}
