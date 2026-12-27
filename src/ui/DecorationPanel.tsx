import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { normalizeDecoration, sameDecoration } from '../decoration'
import { useEditor } from '../core/store'
import type { Layer } from '../model'
import { NumericSlider } from './NumericSlider'
import { Button } from './primitives'

function DecorationColor({
  label,
  value,
  disabled,
  commit,
}: {
  label: string
  value: string
  disabled: boolean
  commit: (color: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [picker, setPicker] = useState<string | null>(null)
  const valid = (text: string) => /^#?[0-9a-f]{6}$/i.test(text)
  return (
    <div className="ps-fields ps-decoration-color">
      <span>{label}</span>
      <div className="ps-field ps-text-color">
        <input
          type="color"
          aria-label={label}
          disabled={disabled}
          value={picker ?? value}
          ref={(node) => {
            if (!node) return
            // A native picker can send many input events before confirmation.
            const accept = () => {
              setPicker(null)
              commit(node.value)
            }
            node.addEventListener('change', accept)
            return () => node.removeEventListener('change', accept)
          }}
          onInput={(event) =>
            setPicker(event.currentTarget.value === value ? null : event.currentTarget.value)
          }
        />
        <input
          type="text"
          aria-label={label + ' HEX'}
          aria-invalid={draft !== null && !valid(draft.trim())}
          disabled={disabled}
          value={draft ?? (picker ?? value).toUpperCase()}
          spellCheck={false}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={(event) => {
            const text = event.currentTarget.value.trim()
            if (valid(text) && text.toLowerCase() !== value)
              commit('#' + text.slice(-6).toLowerCase())
            setDraft(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.value = value
            else if (event.key !== 'Enter') return
            event.preventDefault()
            event.currentTarget.blur()
          }}
        />
      </div>
    </div>
  )
}

const backgrounds = [
  ['none', '透明'],
  ['solid', '纯色'],
  ['gradient', '渐变'],
] as const

export function DecorationPanel({ layer }: { layer: Layer }) {
  const values = normalizeDecoration(layer.decoration ?? {})
  const disabled = !layer.visible || !!layer.locked
  const { setDecoration, resetDecoration, previewDecoration, finishDecoration } =
    useEditor.getState()
  function slider(
    property:
      | 'radius'
      | 'borderWidth'
      | 'padding'
      | 'gradientAngle'
      | 'shadowOpacity'
      | 'shadowX'
      | 'shadowY'
      | 'shadowBlur',
    label: string,
    max: number,
    unit = 'px',
    min = 0,
    caption = label,
  ) {
    return (
      <NumericSlider
        label={label}
        caption={caption}
        value={values[property]}
        min={min}
        max={max}
        unit={unit}
        disabled={disabled}
        commit={(amount) => setDecoration(layer.id, { [property]: amount })}
        preview={(amount) => previewDecoration(layer.id, { [property]: amount })}
        finish={finishDecoration}
      />
    )
  }
  function color(
    property: 'backgroundColor' | 'gradientColor' | 'shadowColor' | 'borderColor',
    label: string,
  ) {
    return (
      <DecorationColor
        key={property}
        label={label}
        value={values[property]}
        disabled={disabled}
        commit={(amount) => setDecoration(layer.id, { [property]: amount })}
      />
    )
  }
  return (
    <div className="ps-decoration">
      <div className="ps-decoration-title">
        边框
        <Button
          size="small"
          variant="outline"
          disabled={disabled || sameDecoration(values)}
          onClick={() => resetDecoration(layer.id)}
        >
          <RotateCcw />
          重置装饰
        </Button>
      </div>
      {!layer.visible && <p>显示图层后可编辑装饰。</p>}
      {slider('radius', '圆角', 512)}
      {slider('borderWidth', '描边宽度', 120)}
      {color('borderColor', '描边颜色')}
      <div className="ps-decoration-title">背景</div>
      {slider('padding', '外边距', 512)}
      <div className="ps-tabs ps-effects" role="group" aria-label="背景类型">
        {backgrounds.map(([type, label]) => (
          <Button
            key={type}
            size="small"
            disabled={disabled}
            aria-pressed={values.background === type}
            onClick={() => setDecoration(layer.id, { background: type })}
          >
            {label}
          </Button>
        ))}
      </div>
      {values.background !== 'none' && color('backgroundColor', '背景颜色')}
      {values.background === 'gradient' && (
        <>
          {color('gradientColor', '渐变终色')}
          {slider('gradientAngle', '渐变角度', 359, '°')}
          <small className="ps-adjustment-hint">0° 从左向右渐变</small>
        </>
      )}
      <div className="ps-decoration-title">
        <Button
          size="small"
          variant="outline"
          aria-pressed={values.shadow}
          disabled={disabled}
          onClick={() => setDecoration(layer.id, { shadow: !values.shadow })}
        >
          阴影
        </Button>
      </div>
      {values.shadow && (
        <>
          {color('shadowColor', '阴影颜色')}
          {slider('shadowOpacity', '阴影不透明度', 100, '%', 0, '不透明度')}
          {slider('shadowX', '阴影水平偏移', 120, 'px', -120, '水平偏移')}
          {slider('shadowY', '阴影垂直偏移', 120, 'px', -120, '垂直偏移')}
          {slider('shadowBlur', '阴影模糊', 60)}
        </>
      )}
    </div>
  )
}
