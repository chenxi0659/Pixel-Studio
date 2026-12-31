import { Trash2, Undo2 } from 'lucide-react'
import type { CollageOptions } from '../model'
import { Button } from './primitives'

type Vertices = NonNullable<CollageOptions['vertices']>

export function CustomContour({
  vertices,
  onChange,
}: {
  vertices: Vertices
  onChange: (next: Vertices) => void
}) {
  const full = vertices.length >= 32
  return (
    <>
      <small>依次点击添加顶点，自动闭合 · {vertices.length}/32</small>
      <svg
        aria-label="绘制轮廓"
        viewBox="0 0 180 180"
        style={{
          display: 'block',
          width: 'min(180px, 100%)',
          margin: '6px auto',
          borderRadius: 'var(--radius)',
          background:
            'radial-gradient(var(--line) 1px, transparent 1px) 50% 50% / 15px 15px var(--surface)',
          cursor: full ? 'default' : 'crosshair',
        }}
        onClick={(event) => {
          if (full) return
          const rect = event.currentTarget.getBoundingClientRect()
          const clamp = (value: number) => Math.min(1, Math.max(0, value))
          const x = clamp((event.clientX - rect.left) / rect.width)
          const y = clamp((event.clientY - rect.top) / rect.height)
          onChange([...vertices, { x, y }])
        }}
      >
        <polygon
          points={vertices.map(({ x, y }) => `${x * 180},${y * 180}`).join(' ')}
          stroke="var(--accent)"
          strokeWidth={1.5}
          fill="var(--accent)"
          fillOpacity={0.14}
        />
        {vertices.map(({ x, y }, index) => (
          <circle
            key={index}
            cx={x * 180}
            cy={y * 180}
            r={3.5}
            fill={index === 0 ? 'var(--fg)' : 'var(--accent)'}
          />
        ))}
      </svg>
      <div className="ps-fields">
        <Button
          size="small"
          disabled={!vertices.length}
          onClick={() => onChange(vertices.slice(0, -1))}
        >
          <Undo2 />
          撤回上点
        </Button>
        <Button size="small" disabled={!vertices.length} onClick={() => onChange([])}>
          <Trash2 />
          清空点
        </Button>
      </div>
    </>
  )
}
