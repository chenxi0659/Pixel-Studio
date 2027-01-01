// V1 layer coordinates must remain representable after a copy or paste.
export const MAX_COORDINATE = 1e9

export function isDimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export function sizeError(width: number, height: number): string | null {
  if (!isDimension(width) || !isDimension(height)) return '宽高须为大于零且可精确表示的安全整数'
  return null
}

export function checkSize(width: number, height: number) {
  const error = sizeError(width, height)
  if (error) throw new Error(error)
}
