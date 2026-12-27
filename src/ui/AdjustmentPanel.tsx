import { Contrast, RotateCcw } from 'lucide-react'
import { normalizeAdjustments, sameAdjustments } from '../adjustments'
import { useEditor } from '../core/store'
import type { Layer } from '../model'
import { NumericSlider } from './NumericSlider'
import { Button } from './primitives'

const controls = [
  { property: 'brightness', label: '亮度', min: -100, max: 100, unit: '%' },
  { property: 'contrast', label: '对比度', min: -100, max: 100, unit: '%' },
  { property: 'saturation', label: '饱和度', min: -100, max: 100, unit: '%' },
  { property: 'exposure', label: '曝光', min: -200, max: 200, unit: '' },
  { property: 'temperature', label: '色温', min: -100, max: 100, unit: '%' },
  { property: 'sharpness', label: '锐化', min: 0, max: 100, unit: '%' },
  { property: 'blur', label: '模糊', min: 0, max: 20, unit: 'px' },
] as const

export function AdjustmentPanel({ layer }: { layer: Layer }) {
  const values = normalizeAdjustments(layer.adjustments ?? {})
  const disabled = !layer.visible || !!layer.locked
  const { setAdjustments, resetAdjustments, previewAdjustments, finishAdjustments } =
    useEditor.getState()
  return (
    <div className="ps-adjustments">
      {controls.map(({ property, ...control }) => (
        <NumericSlider
          key={property}
          {...control}
          value={values[property]}
          valueText={
            property === 'exposure' ? (values.exposure / 100).toFixed(2) + ' EV' : undefined
          }
          disabled={disabled}
          commit={(amount) => setAdjustments(layer.id, { [property]: amount })}
          preview={(amount) => previewAdjustments(layer.id, { [property]: amount })}
          finish={finishAdjustments}
        />
      ))}
      <small className="ps-adjustment-hint">
        曝光 100 = 1 EV · 色温负冷正暖
        <br />
        整图模糊按原图像素计算，局部请用打码。
      </small>
      <div className="ps-fields">
        <Button
          size="small"
          variant="outline"
          aria-pressed={values.monochrome}
          disabled={disabled}
          onClick={() => setAdjustments(layer.id, { monochrome: !values.monochrome })}
        >
          <Contrast />
          黑白
        </Button>
        <Button
          size="small"
          variant="outline"
          disabled={disabled || sameAdjustments(values)}
          onClick={() => resetAdjustments(layer.id)}
        >
          <RotateCcw />
          重置调整
        </Button>
      </div>
      {!layer.visible && <p>显示图层后可调整图片。</p>}
    </div>
  )
}
