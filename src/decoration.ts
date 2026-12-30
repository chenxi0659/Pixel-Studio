import type { ImageDecoration } from './model'

export const defaultDecoration: Readonly<ImageDecoration> = {
  radius: 0,
  borderWidth: 0,
  borderColor: '#ffffff',
  padding: 0,
  background: 'none',
  backgroundColor: '#ffffff',
  gradientColor: '#7165f5',
  gradientAngle: 0,
  shadow: false,
  shadowColor: '#000000',
  shadowOpacity: 35,
  shadowX: 0,
  shadowY: 8,
  shadowBlur: 16,
}

function integer(value: number | undefined, min: number, max: number, fallback = 0) {
  return value !== undefined && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback
}

function hex(value: string | undefined, fallback: string) {
  return value !== undefined && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback
}

export function normalizeDecoration(input: Partial<ImageDecoration>): ImageDecoration {
  const d = defaultDecoration
  const { artFrame, tape } = input
  return {
    ...((artFrame === 'instant' || artFrame === 'film' || artFrame === 'torn') && { artFrame }),
    ...(tape === true && { tape }),
    radius: integer(input.radius, 0, 512),
    borderWidth: integer(input.borderWidth, 0, 120),
    borderColor: hex(input.borderColor, d.borderColor),
    padding: integer(input.padding, 0, 512),
    background:
      input.background === 'solid' || input.background === 'gradient' ? input.background : 'none',
    backgroundColor: hex(input.backgroundColor, d.backgroundColor),
    gradientColor: hex(input.gradientColor, d.gradientColor),
    gradientAngle: integer(input.gradientAngle, 0, 359),
    shadow: input.shadow === true,
    shadowColor: hex(input.shadowColor, d.shadowColor),
    shadowOpacity: integer(input.shadowOpacity, 0, 100, d.shadowOpacity),
    shadowX: integer(input.shadowX, -120, 120, d.shadowX),
    shadowY: integer(input.shadowY, -120, 120, d.shadowY),
    shadowBlur: integer(input.shadowBlur, 0, 60, d.shadowBlur),
  }
}

const keys = Object.keys(defaultDecoration) as (keyof ImageDecoration)[]

export function sameDecoration(a: Partial<ImageDecoration> = {}, b: Partial<ImageDecoration> = {}) {
  if (a.artFrame !== b.artFrame || a.tape !== b.tape) return false
  return keys.every(
    (key) => (a[key] ?? defaultDecoration[key]) === (b[key] ?? defaultDecoration[key]),
  )
}
