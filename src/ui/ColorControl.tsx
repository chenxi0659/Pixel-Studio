import { useState } from 'react'

export function ColorControl({
  label,
  value,
  commit,
  disabled = false,
}: {
  label: string
  value: string
  commit: (color: string) => void
  disabled?: boolean
}) {
  // Native color pickers emit many input events. Commit the final change only.
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="ps-field ps-text-color">
      <input
        type="color"
        aria-label={label}
        disabled={disabled}
        value={draft ?? value}
        onInput={(event) => setDraft(event.currentTarget.value)}
        ref={(node) => {
          if (!node) return
          const accept = () => {
            setDraft(null)
            commit(node.value)
          }
          node.addEventListener('change', accept)
          return () => node.removeEventListener('change', accept)
        }}
      />
      <span>{(draft ?? value).toUpperCase()}</span>
    </label>
  )
}
