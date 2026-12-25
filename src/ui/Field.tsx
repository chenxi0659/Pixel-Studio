import { useState } from 'react'
type FieldProps = {
  label: string
  prefix: React.ReactNode
  value: number
  commit: (value: number) => void
  unit?: string
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}
export function Field({
  label,
  prefix,
  value,
  commit,
  unit = 'px',
  min,
  max,
  step,
  disabled = false,
}: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const display = Number(value.toFixed(3)).toString()
  return (
    <label className="ps-field">
      <span>{prefix}</span>
      <input
        type="number"
        step={step ?? 'any'}
        min={min}
        max={max}
        aria-label={label}
        disabled={disabled}
        value={draft ?? display}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.currentTarget.value = display
            e.currentTarget.blur()
          }
        }}
        onFocus={(event) => event.target.select()}
        onBlur={(e) => {
          const number = e.currentTarget.valueAsNumber
          if (
            draft !== null &&
            e.currentTarget.value !== display &&
            Number.isFinite(number) &&
            e.currentTarget.validity.valid
          )
            commit(number)
          setDraft(null)
        }}
      />
      <small>{unit}</small>
    </label>
  )
}
