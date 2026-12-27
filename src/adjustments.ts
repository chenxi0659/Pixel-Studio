import type { Adjustments } from './model'

export const neutral: Adjustments = { brightness: 0, contrast: 0, saturation: 0 }

function percent(value = 0) {
  return Number.isFinite(value) ? Math.max(-100, Math.min(100, Math.round(value))) : 0
}

export function normalizeAdjustments(input: Partial<Adjustments>): Adjustments {
  return {
    brightness: percent(input.brightness),
    contrast: percent(input.contrast),
    saturation: percent(input.saturation),
  }
}

export function sameAdjustments(a = neutral, b = neutral) {
  return a.brightness === b.brightness && a.contrast === b.contrast && a.saturation === b.saturation
}
