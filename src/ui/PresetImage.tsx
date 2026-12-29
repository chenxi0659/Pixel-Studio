import { FlipHorizontal, FlipVertical, Maximize, RotateCcw } from 'lucide-react'
import { neutral, normalizeAdjustments, sameAdjustments } from '../adjustments'
import { fitPresetPicture } from '../core/preset'
import { useEditor } from '../core/store'
import type { PresetWindow } from '../model'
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
      <small>100% 为等比铺满当前窗口的图框尺寸。</small>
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
