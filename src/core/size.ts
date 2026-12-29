// V1 layer coordinates must remain representable after a copy or paste.
export const MAX_COORDINATE = 1e9

// One RGBA surface at the pixel limit uses 128 MiB, before effects and encoding.
export function sizeError(width: number, height: number): string | null {
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8192))
    return '宽高须为 1–8192 的整数'
  if (width * height > 33554432) return '总像素不能超过 33554432，请减小宽度或高度'
  return null
}

export function checkSize(width: number, height: number) {
  const error = sizeError(width, height)
  if (error) throw new Error(error)
}
