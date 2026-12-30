import { useId, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Images, Shuffle } from 'lucide-react'
import { useEditor } from '../core/store'
import type { ArtLayoutOptions } from '../model'
import { Button } from './primitives'

const layouts = [
  ['stack', '散落堆叠'],
  ['focus', '重心构图'],
] as const

function LayoutIcon({ mode }: Pick<ArtLayoutOptions, 'mode'>) {
  return (
    <svg aria-hidden width="22" height="18" viewBox="0 0 26 21" fill="currentColor">
      {mode === 'stack' ? (
        <>
          <rect
            x="2"
            y="5"
            width="13"
            height="11"
            rx="1"
            transform="rotate(-16 8 10)"
            opacity=".55"
          />
          <rect
            x="11"
            y="3"
            width="13"
            height="11"
            rx="1"
            transform="rotate(14 17 8)"
            opacity=".75"
          />
          <rect x="7" y="8" width="13" height="11" rx="1" stroke="var(--panel)" />
        </>
      ) : (
        <>
          <rect x="1" y="1" width="9" height="7" rx="1" opacity=".65" />
          <rect x="16" y="13" width="9" height="7" rx="1" opacity=".65" />
          <rect x="5" y="4" width="16" height="13" rx="1" stroke="var(--panel)" />
        </>
      )}
    </svg>
  )
}

export function ArtCollagePanel() {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<ArtLayoutOptions['mode']>('stack')
  const [tilt, setTilt] = useState('15')
  const [spread, setSpread] = useState('60')
  const lastSeed = useRef<number | null>(null)
  const errorId = useId()
  const fields = [
    { label: '最大倾角', value: tilt, change: setTilt, max: 45, unit: '°' },
    { label: '散落范围', value: spread, change: setSpread, max: 100, unit: '%' },
  ]
  const invalid = fields.filter(({ value, max }) => {
    const n = Number(value)
    return value === '' || !Number.isInteger(n) || n < 0 || n > max
  })

  function rearrange() {
    if (invalid.length) return
    const [random] = crypto.getRandomValues(new Uint32Array(1))
    const seed = random === lastSeed.current ? (random + 1) >>> 0 : random
    lastSeed.current = seed
    useEditor.getState().rearrangeArt({ mode, tilt: Number(tilt), spread: Number(spread), seed })
  }

  return (
    <div
      className="ps-collage"
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.stopPropagation()
        if (event.repeat || event.target instanceof HTMLInputElement) event.preventDefault()
      }}
    >
      <Button size="small" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Images />
        艺术拼贴{open ? <ChevronUp /> : <ChevronDown />}
      </Button>
      <form hidden={!open} noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="ps-tabs" role="group" aria-label="艺术拼贴布局">
          {layouts.map(([key, label]) => (
            <Button key={key} size="small" aria-pressed={mode === key} onClick={() => setMode(key)}>
              <LayoutIcon mode={key} />
              {label}
            </Button>
          ))}
        </div>
        <small>图片可重叠，保留原图的调色和装饰。</small>
        {fields.map((field) => (
          <div className="ps-fields" key={field.label}>
            <label className="ps-field">
              <span>{field.label}</span>
              <input
                type="number"
                required
                min={0}
                max={field.max}
                step={1}
                aria-label={field.label}
                aria-invalid={invalid.includes(field)}
                aria-describedby={invalid.includes(field) ? errorId : undefined}
                value={field.value}
                onChange={(event) => field.change(event.currentTarget.value)}
              />
              <small>{field.unit}</small>
            </label>
          </div>
        ))}
        {invalid.length > 0 && (
          <div className="ps-error" role="alert" id={errorId}>
            {invalid.map(({ label, max }) => `${label}需为 0–${max} 的整数。`).join('')}
          </div>
        )}
        <div className="ps-fields">
          <Button
            size="default"
            variant="default"
            disabled={invalid.length > 0}
            onClick={rearrange}
          >
            <Shuffle />
            重新排列
          </Button>
        </div>
      </form>
    </div>
  )
}
