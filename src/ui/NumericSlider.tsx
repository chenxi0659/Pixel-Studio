import { useCallback, useEffect, useRef } from 'react'
import { Field } from './Field'

export function NumericSlider({
  label,
  caption = label,
  value,
  min,
  max,
  unit,
  valueText,
  disabled,
  commit,
  preview,
  finish,
}: {
  label: string
  caption?: string
  value: number
  min: number
  max: number
  unit: string
  valueText?: string
  disabled: boolean
  commit: (value: number) => void
  preview: (value: number) => void
  finish: (cancel?: boolean) => void
}) {
  const drag = useRef<{ pointer: number; cancelled: boolean } | null>(null)
  // A native slider can keep emitting input while the pointer is down
  // even after focus changes. Ignore those samples until capture ends.
  const interrupt = useCallback(() => {
    const active = drag.current
    if (!active || active.cancelled) return
    active.cancelled = true
    finish(true)
  }, [finish])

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
    if (!active.cancelled) finish(cancel)
  }

  return (
    <div className="ps-fields ps-adjustment">
      <span>{caption}</span>
      <input
        type="range"
        aria-label={label + '滑块'}
        aria-valuetext={valueText ?? value + unit}
        disabled={disabled}
        min={min}
        max={max}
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
          else if (!drag.current.cancelled) preview(amount)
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
        unit={unit}
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        commit={commit}
      />
    </div>
  )
}
