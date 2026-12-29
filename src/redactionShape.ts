import type { Crop, RedactionOptions } from './model'

// The rendered mask is defined in original image pixels, before any layer transform.
export function redactionPixelRect(rect: Crop, w: number, h: number): Crop {
  const x = Math.floor(rect.x * w)
  const y = Math.floor(rect.y * h)
  return {
    x,
    y,
    width: Math.ceil((rect.x + rect.width) * w) - x,
    height: Math.ceil((rect.y + rect.height) * h) - y,
  }
}

export function redactionRadius({ brushSize, effect }: RedactionOptions) {
  // Preserve the solid cover's extra pixel against antialiasing at the edge.
  return brushSize / 2 + (effect === 'solid' ? 1 : 0)
}
