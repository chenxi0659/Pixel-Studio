import { memo, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, FlipHorizontal, FlipVertical, Maximize, RotateCcw } from 'lucide-react'
import { neutral, normalizeAdjustments, sameAdjustments } from '../adjustments'
import { fitPresetPicture } from '../core/preset'
import { availablePresetSource } from '../core/presetReflow'
import { useEditor } from '../core/store'
import type { PresetPictureChange, PresetWindow } from '../model'
import { Field } from './Field'
import { Button } from './primitives'

const adjustments = [
  ['brightness', '亮度', -100, 100, '%'],
  ['contrast', '对比度', -100, 100, '%'],
  ['saturation', '饱和度', -100, 100, '%'],
  ['exposure', '曝光', -200, 200, ''],
  ['temperature', '色温', -100, 100, '%'],
  ['sharpness', '锐化', 0, 100, '%'],
  ['blur', '模糊', 0, 20, 'px'],
] as const

// Sources cannot change during a drag. Subscribe to committed layers, not gesture samples.
const PictureSource = memo(function PictureSource({ windowId }: { windowId: string }) {
  const parentId = useEditor((s) => (s.presetEdit?.mode === 'edit' ? s.presetEdit.parent.id : null))
  const layers = useEditor((s) => s.project.layers)
  const { changePresetPicture } = useEditor.getState()
  const group = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<{ value: string; source: string; target: string } | null>(
    null,
  )
  const parent = parentId ? layers.find((layer) => layer.id === parentId) : undefined
  const windows = parent?.preset?.windows ?? []
  const target = windows.find((w) => w.id === windowId)?.image.id
  const available = target ? layers.filter(availablePresetSource) : []
  function resolve(value: string) {
    if (value.startsWith('layer:')) return available.find((l) => l.id === value.slice(6))?.id
    const slot = windows.find((w) => w.id === value.slice(7))
    if (slot && slot.id !== windowId && slot.image.visible && !slot.image.locked)
      return slot.image.id
  }
  // History can remove a slot or give its ID to another photo without remounting this panel.
  const stale = !!picked && (picked.target !== target || resolve(picked.value) !== picked.source)
  useLayoutEffect(() => {
    if (!stale) return
    // Return focus before clearing the choice disables or removes the active button.
    const panel = group.current
    const active = document.activeElement
    if (active instanceof HTMLButtonElement && panel?.contains(active))
      panel.focus({ preventScroll: true })
    setPicked(null)
  }, [stale])
  if (!target) return null
  const value = picked?.value ?? ''
  const sourceWindowId = value.startsWith('window:') ? value.slice(7) : ''
  const sourceLayerId = value.startsWith('layer:') ? value.slice(6) : ''
  function apply(change: PresetPictureChange) {
    if (!changePresetPicture(change)) return
    setPicked(null)
    group.current?.focus({ preventScroll: true })
  }
  return (
    <div ref={group} role="group" tabIndex={-1} aria-label="更换预设图片">
      <p>
        更换图片 <small>按目标窗口重新铺满</small>
      </p>
      <div className="ps-fields">
        <label className="ps-field ps-text-select">
          <select
            aria-label="更换图片来源"
            value={value}
            onChange={(event) => {
              const value = event.currentTarget.value
              const source = resolve(value)
              setPicked(source ? { value, source, target } : null)
            }}
          >
            <option value="" disabled>
              选择其他窗口或普通图层…
            </option>
            <optgroup label="窗口图片 · 交换或复用">
              {windows.map(
                ({ id, image }, i) =>
                  id !== windowId && (
                    <option
                      key={id}
                      value={`window:${id}`}
                      disabled={!image.visible || image.locked}
                    >
                      窗口 {i + 1} · {image.name}
                    </option>
                  ),
              )}
            </optgroup>
            {!!available.length && (
              <optgroup label="普通图片 · 从底到顶 · 替换">
                {available.map((image, i) => (
                  <option key={image.id} value={`layer:${image.id}`}>
                    {i + 1} · {image.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <ChevronDown />
        </label>
      </div>
      <div className="ps-fields">
        {sourceLayerId ? (
          <Button
            size="small"
            variant="outline"
            onClick={() => apply({ kind: 'replace', sourceLayerId })}
          >
            替换图片
          </Button>
        ) : (
          <>
            <Button
              size="small"
              variant="outline"
              disabled={!sourceWindowId}
              onClick={() => apply({ kind: 'swap', sourceWindowId })}
            >
              交换图片
            </Button>
            <Button
              size="small"
              variant="outline"
              disabled={!sourceWindowId}
              onClick={() => apply({ kind: 'reuse', sourceWindowId })}
            >
              复用图片
            </Button>
          </>
        )}
      </div>
      <small>
        {sourceLayerId
          ? '将普通图片移入当前窗口，原图在预设下方恢复完整显示。'
          : sourceWindowId
            ? '交换会互换两图；复用会创建独立副本，原图在预设下方恢复完整显示。'
            : !available.length
              ? '如需替换，请先在预设外准备可见、未锁定且未成组的图片。'
              : '选其他窗口可交换或复用，选普通图片可替换。'}
      </small>
    </div>
  )
})

export function PresetImage({ item }: { item: PresetWindow }) {
  const { updatePreset } = useEditor.getState()
  const { image, frame } = item
  const x = image.x - (frame.left + frame.right) / 2
  const y = image.y - (frame.top + frame.bottom) / 2
  const anchor = { x: image.x, y: image.y }
  const scale = (image.width / fitPresetPicture(image, frame).width) * 100
  const values = normalizeAdjustments(image.adjustments ?? {})
  function move(x: number, y: number) {
    updatePreset({ kind: 'image', anchor, factor: 1, delta: { x, y } })
  }
  return (
    <>
      <p>
        图片偏移 <small>相对窗口中心 · 预设内像素</small>
      </p>
      <div className="ps-fields">
        <Field prefix="X" label="图片水平偏移" value={x} commit={(v) => move(v - x, 0)} />
        <Field prefix="Y" label="图片垂直偏移" value={y} commit={(v) => move(0, v - y)} />
      </div>
      <div className="ps-fields ps-preset-scale">
        <Field
          prefix="缩放"
          label="图片缩放"
          unit="%"
          min={0.001}
          value={scale}
          commit={(v) => updatePreset({ kind: 'image', anchor, factor: v / scale })}
        />
        <Button size="small" variant="outline" onClick={() => updatePreset({ kind: 'fit' })}>
          <Maximize />
          重新铺满
        </Button>
      </div>
      <small>100% 等比铺满。拖动吸附窗口中心和边缘，按住 Alt 暂停。</small>
      <PictureSource windowId={item.id} />
      <div className="ps-fields">
        <Field
          prefix="不透明度"
          label="图片不透明度"
          unit="%"
          value={image.opacity * 100}
          min={0}
          max={100}
          commit={(v) => updatePreset({ kind: 'picture', opacity: v / 100 })}
        />
        <Button
          hint="水平翻转"
          aria-pressed={!!image.flipX}
          onClick={() => updatePreset({ kind: 'picture', flipX: !image.flipX })}
        >
          <FlipHorizontal />
        </Button>
        <Button
          hint="垂直翻转"
          aria-pressed={!!image.flipY}
          onClick={() => updatePreset({ kind: 'picture', flipY: !image.flipY })}
        >
          <FlipVertical />
        </Button>
      </div>
      <p>
        调色与滤镜 <small>曝光 100 = 1 EV</small>
      </p>
      <div className="ps-preset-adjustments">
        {adjustments.map(([key, name, min, max, unit]) => (
          <Field
            key={key}
            label={name}
            prefix={name}
            value={values[key]}
            min={min}
            max={max}
            step={1}
            unit={unit}
            commit={(amount) => updatePreset({ kind: 'picture', adjustments: { [key]: amount } })}
          />
        ))}
        <Button
          size="small"
          variant="outline"
          aria-pressed={values.monochrome}
          onClick={() =>
            updatePreset({ kind: 'picture', adjustments: { monochrome: !values.monochrome } })
          }
        >
          黑白
        </Button>
      </div>
      <div className="ps-fields">
        <Button
          size="small"
          variant="outline"
          disabled={sameAdjustments(values)}
          onClick={() => updatePreset({ kind: 'picture', adjustments: neutral })}
        >
          <RotateCcw />
          重置调整
        </Button>
      </div>
    </>
  )
}
