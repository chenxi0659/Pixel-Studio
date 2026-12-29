import type { PresetLayout } from '../core/presetLayouts'

interface Props {
  layout: PresetLayout
  width: number
  height: number
}

/** Show only the window geometry. No asset lookup, including for pictures with redactions. */
export function PresetThumbnail({ layout, width, height }: Props) {
  const line = Math.max(width, height) / 100
  return (
    <svg
      role="img"
      aria-label={layout.name}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      fill="currentColor"
      stroke="var(--panel)"
    >
      {layout.slots.map(({ id, frame: { left, top, right, bottom } }) => (
        <rect
          key={id}
          x={left}
          y={top}
          width={right - left}
          height={bottom - top}
          strokeWidth={Math.min(line, (right - left) / 3, (bottom - top) / 3)}
        />
      ))}
    </svg>
  )
}
