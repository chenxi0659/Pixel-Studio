import { useState, type Ref } from 'react'
import { Dialog } from 'radix-ui'
import { ImageMinus, Images } from 'lucide-react'
import { availablePresetSource } from '../core/presetReflow'
import { useEditor } from '../core/store'
import type { PresetCountChange, PresetEdit } from '../model'
import { Layouts } from './PresetChooser'
import { Button } from './primitives'

const pageSize = 100

function CountSelection({ edit, close }: { edit: PresetEdit; close: () => void }) {
  const layers = useEditor((s) => s.project.layers)
  const { windows } = edit.parent.preset
  const [target, setTarget] = useState(String(windows.length))
  const [picked, setPicked] = useState<string[]>([])
  const [page, setPage] = useState(0)
  const [change, setChange] = useState<PresetCountChange | null>(null)
  if (change)
    return <Layouts edit={edit} change={change} close={close} back={() => setChange(null)} />

  const count = Number(target)
  const valid = Number.isInteger(count) && count >= 2 && count <= 100
  const needed = valid ? Math.abs(count - windows.length) : 0
  const adding = count > windows.length
  const options = !needed
    ? []
    : adding
      ? layers.filter(availablePresetSource)
      : windows.map(({ id, image }) => ({ id, name: image.name }))
  const pages = Math.ceil(options.length / pageSize)
  const start = page * pageSize
  const selected = new Set(picked)
  const complete = needed > 0 && selected.size === needed

  function next() {
    // Keep source order independent of the order in which boxes were checked.
    const ids = options.filter(({ id }) => selected.has(id)).map(({ id }) => id)
    if (!needed || ids.length !== needed) return
    setChange({ removeWindowIds: adding ? [] : ids, addLayerIds: adding ? ids : [] })
  }

  return (
    <>
      <div className="ps-preset-dialog-head">
        <Dialog.Title>调整图片数量</Dialog.Title>
        <Dialog.Close asChild>
          <Button size="small" variant="outline">
            取消
          </Button>
        </Dialog.Close>
      </div>
      <Dialog.Description>
        当前 {windows.length} 张，可调整为 2–100
        张。普通图片按图层从底到顶编号，选中的图片按此顺序移入预设。移出的图片恢复完整画面，作为普通图层保留在预设下方，可能从窗口间隙露出。
      </Dialog.Description>
      <div className="ps-preset-gap">
        <label className="ps-field">
          <span>目标数量</span>
          <input
            type="number"
            aria-label="目标图片数量"
            min={2}
            max={100}
            step={1}
            required
            autoFocus
            value={target}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setTarget(event.currentTarget.value)
              setPicked([])
              setPage(0)
            }}
          />
          <small>张</small>
        </label>
        <span role="status">
          {!valid
            ? '请输入 2–100 之间的整数。'
            : !needed
              ? '请先更改图片数量。'
              : `请选择要${adding ? '加入' : '移出'}的图片 · 已选 ${picked.length} / ${needed} 张`}
        </span>
      </div>
      {needed > options.length && (
        <div role="alert" className="ps-error">
          仅有 {options.length}{' '}
          张可见、未锁定且未成组的普通图片。请减少加入数量，或退出编辑后导入图片。
        </div>
      )}
      {pages > 1 && (
        <label className="ps-preset-count-pages">
          普通图片 · 从底到顶，共 {options.length} 张
          <select
            aria-label="普通图片编号范围"
            value={page}
            onChange={(event) => setPage(Number(event.currentTarget.value))}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i}>
                {i * pageSize + 1} – {Math.min((i + 1) * pageSize, options.length)}
              </option>
            ))}
          </select>
        </label>
      )}
      {options.length > 0 && (
        <div
          key={`${target}:${page}`}
          className="ps-preset-count-list"
          role="group"
          aria-label={adding ? '加入图片' : '移出子图'}
        >
          {options.slice(start, start + pageSize).map(({ id, name }, index) => {
            const label = `${adding ? '普通图片' : '子图'} ${start + index + 1} · ${name}`
            const checked = selected.has(id)
            return (
              <label key={id} title={label}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={complete && !checked}
                  onChange={() =>
                    setPicked(checked ? picked.filter((key) => key !== id) : [...picked, id])
                  }
                />
                <span>{label}</span>
              </label>
            )
          })}
        </div>
      )}
      <Button
        className="ps-preset-count-next"
        size="default"
        variant="default"
        disabled={!complete}
        onClick={next}
      >
        选择布局
      </Button>
    </>
  )
}

export function PresetCount({ edit, ref }: { edit: PresetEdit; ref?: Ref<HTMLButtonElement> }) {
  const [open, setOpen] = useState(false)
  const { windows } = edit.parent.preset
  const separate = edit.target === 'image'
  const reason =
    separate && windows.length < 3
      ? '预设至少保留两张图片。请退出编辑后选择「解除预设」，保留两张完整图片。'
      : windows.some(({ image }) => image.locked || !image.visible)
        ? '需要所有子图均可见且未锁定，才能调整图片数量。'
        : ''
  const close = () => setOpen(false)
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button
          ref={ref}
          className="ps-preset-choose"
          size="small"
          variant="outline"
          disabled={!!reason}
          aria-description={reason || undefined}
        >
          {separate ? <ImageMinus /> : <Images />}
          {separate ? '分离此图' : '调整图片数量'}
        </Button>
      </Dialog.Trigger>
      {reason && <small>{reason}</small>}
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content className="ps-preset-dialog">
          {separate ? (
            <Layouts
              edit={edit}
              change={{ removeWindowIds: [edit.windowId], addLayerIds: [] }}
              close={close}
            />
          ) : (
            <CountSelection edit={edit} close={close} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
