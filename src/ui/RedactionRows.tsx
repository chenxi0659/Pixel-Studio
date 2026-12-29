import { useState, type ReactNode } from 'react'
import type { RedactionLayer } from '../model'

const pageSize = 100

/** Bound the number of buttons mounted per image, even for a full 10,000-region project. */
export function RedactionRows({
  rows,
  activeId,
  label,
  children,
}: {
  rows: RedactionLayer[]
  activeId?: string | null
  label: string
  children: (row: RedactionLayer) => ReactNode
}) {
  const [manual, setManual] = useState<number | null>(null)
  const count = Math.ceil(rows.length / pageSize)
  const index = activeId ? rows.findIndex((r) => r.value.id === activeId) : -1
  const current = index < 0 ? 0 : Math.floor((rows.length - 1 - index) / pageSize)
  const [follow, setFollow] = useState({ activeId, current })
  if (follow.activeId !== activeId || follow.current !== current) {
    setFollow({ activeId, current })
    setManual(null)
  }
  const page = Math.max(0, Math.min(count - 1, manual ?? current))
  const end = rows.length - page * pageSize
  return (
    <>
      {count > 1 && (
        <label className="ps-redaction-pages">
          共 {rows.length} 项
          <select
            aria-label={label}
            value={page}
            onChange={(e) => setManual(Number(e.target.value))}
          >
            {Array.from({ length: count }, (_, i) => {
              const last = rows.length - i * pageSize
              return (
                <option key={i} value={i}>
                  {last} – {Math.max(1, last - pageSize + 1)}
                </option>
              )
            })}
          </select>
        </label>
      )}
      {rows
        .slice(Math.max(0, end - pageSize), end)
        .reverse()
        .map(children)}
    </>
  )
}
