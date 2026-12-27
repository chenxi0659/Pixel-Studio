import type { Adjustments } from './model'

export const neutral: Readonly<Adjustments> = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  temperature: 0,
  monochrome: false,
  sharpness: 0,
  blur: 0,
}

function normalizeNumber(value = 0, limit = 100) {
  return Number.isFinite(value) ? Math.max(-limit, Math.min(limit, Math.round(value))) : 0
}

export function normalizeAdjustments(input: Partial<Adjustments>): Adjustments {
  return {
    brightness: normalizeNumber(input.brightness),
    contrast: normalizeNumber(input.contrast),
    saturation: normalizeNumber(input.saturation),
    exposure: normalizeNumber(input.exposure, 200),
    temperature: normalizeNumber(input.temperature),
    monochrome: input.monochrome === true,
    sharpness: Math.max(0, normalizeNumber(input.sharpness)),
    blur: Math.max(0, normalizeNumber(input.blur, 20)),
  }
}

const keys = Object.keys(neutral) as (keyof Adjustments)[]

export function sameAdjustments(
  a: Partial<Adjustments> = neutral,
  b: Partial<Adjustments> = neutral,
) {
  return keys.every((key) => (a[key] ?? neutral[key]) === (b[key] ?? neutral[key]))
}
