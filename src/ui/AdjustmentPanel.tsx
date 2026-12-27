import { useCallback, useEffect, useRef } from 'react'
import { Contrast, RotateCcw } from 'lucide-react'
import { normalizeAdjustments, sameAdjustments } from '../adjustments'
import { useEditor } from '../core/store'
import type { Layer } from '../model'
import { Field } from './Field'
import { Button } from './primitives'

const controls = [
  ['brightness', '亮度'],
  ['contrast', '对比度'],
  ['saturation', '饱和度'],
  ['exposure', '曝光'],
  ['temperature', '色温'],
] as const

function AdjustmentRow({
  layer,
  property,
  label,
  value,
}: {
  layer: Layer
  property: (typeof controls)[number][0]
  label: string
  value: number
}) {
  const { setAdjustments, previewAdjustments, finishAdjustments } = useEditor.getState()
  const drag = useRef<{ pointer: number; cancelled: boolean } | null>(null)
  const disabled = !layer.visible || !!layer.locked
  const exposure = property === 'exposure'
  const limit = exposure ? 200 : 100
  const commit = (amount: number) => setAdjustments(layer.id, { [property]: amount })

  // A native slider can keep emitting input while the pointer is down
  // even after focus changes. Ignore those samples until capture ends.
  const interrupt = useCallback(() => {
    const active = drag.current
    if (!active || active.cancelled) return
    active.cancelled = true
    finishAdjustments(true)
  }, [finishAdjustments])

  useEffect(() => {
    window.addEventListener('blur', interrupt)
    return () => {
      window.removeEventListener('blur', interrupt)
      interrupt()
    }
  }, [interrupt])

  function end(cancel = false) {
    const active = drag.current
    if (!active) return
    drag.current = null
    if (!active.cancelled) finishAdjustments(cancel)
  }

  return (
    <div className="ps-fields ps-adjustment">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label + '滑块'}
        aria-valuetext={exposure ? (value / 100).toFixed(2) + ' EV' : undefined}
        disabled={disabled}
        min={-limit}
        max={limit}
        step={1}
        value={value}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return
          drag.current = { pointer: event.pointerId, cancelled: false }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onChange={(event) => {
          const amount = event.currentTarget.valueAsNumber
          if (!drag.current) commit(amount)
          else if (!drag.current.cancelled) previewAdjustments(layer.id, { [property]: amount })
        }}
        onPointerUp={(event) => {
          if (drag.current?.pointer !== event.pointerId) return
          end()
          event.currentTarget.blur()
        }}
        onPointerCancel={() => end(true)}
        onLostPointerCapture={() => end(true)}
        onBlur={interrupt}
        onKeyDown={(event) => {
          if (event.key === 'Tab' && drag.current) event.preventDefault()
          if (event.key !== 'Escape') return
          event.preventDefault()
          if (drag.current) interrupt()
          else event.currentTarget.blur()
        }}
      />
      <Field
        label={label}
        prefix={null}
        unit={exposure ? '' : '%'}
        min={-limit}
        max={limit}
        step={1}
        value={value}
        disabled={disabled}
        commit={commit}
      />
    </div>
  )
}

export function AdjustmentPanel({ layer }: { layer: Layer }) {
  const values = normalizeAdjustments(layer.adjustments ?? {})
  const disabled = !layer.visible || !!layer.locked
  const { setAdjustments, resetAdjustments } = useEditor.getState()
  return (
    <div className="ps-adjustments">
      {controls.map(([property, label]) => (
        <AdjustmentRow
          key={property}
          layer={layer}
          property={property}
          label={label}
          value={values[property]}
        />
      ))}
      <small className="ps-adjustment-hint">曝光 100 = 1 EV · 色温负冷正暖</small>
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
