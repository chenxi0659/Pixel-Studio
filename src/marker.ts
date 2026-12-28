import type { Layer, Marker, MarkerStyle, UV } from './model'

export const defaultMarker: MarkerStyle = { diameter: 64, color: '#ff453a' }

export function validMarkerNumber(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 9999
}

export function validMarkerColor(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value)
}

export function markerDiameter(value: number) {
  return Math.min(512, Math.max(16, value))
}

// Derive the sequence from the document so undo, deletion and paste never
// leave a separate counter out of sync. Hidden and locked markers still count.
export function nextMarkerNumber(layers: readonly Layer[]) {
  let max = 0
  for (const { marker } of layers) if (marker) max = Math.max(max, marker.number)
  if (max < 9999) return max + 1
  const used = new Set(layers.map((l) => l.marker?.number))
  for (let n = 1; n <= 9999; n++) if (!used.has(n)) return n
  return 0
}

export function makeMarker(style: MarkerStyle, number: number, point: UV): Layer {
  const size = markerDiameter(style.diameter)
  return {
    id: crypto.randomUUID(),
    name: '序号 ' + number,
    marker: { number, color: style.color },
    x: point.x,
    y: point.y,
    width: size,
    height: size,
    visible: true,
    rotation: 0,
    opacity: 1,
  }
}

// Choose the greater contrast ratio against the opaque sRGB circle.
export function markerTextColor(color: string) {
  function linear(start: number) {
    const v = parseInt(color.slice(start, start + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5)
  return (luminance + 0.05) ** 2 >= 0.0525 ? '#000000' : '#ffffff'
}

let scratch: HTMLCanvasElement | undefined

export class MarkerBufferError extends Error {}

export function drawMarker(ctx: CanvasRenderingContext2D, marker: Marker, diameter: number) {
  if (ctx.globalAlpha === 1) return drawFace(ctx, marker, diameter)
  // Apply layer opacity once to the combined glyph and circle. Reuse one
  // bounded surface rather than retaining a bitmap for each history item.
  const canvas = (scratch ??= document.createElement('canvas'))
  const { a, b, c, d } = ctx.getTransform()
  const scale = Math.max(Math.hypot(a, c), Math.hypot(b, d))
  const size = Math.min(4096, Math.max(128, Math.ceil(diameter * Math.max(2, scale))))
  // A new canvas is 300 × 150, so its width can already match on the first draw.
  if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size
  try {
    const face = canvas.getContext('2d')
    if (!face || face.isContextLost()) throw new MarkerBufferError('无法创建序号标记缓冲，请重试')
    face.clearRect(0, 0, size, size)
    face.save()
    face.translate(size / 2, size / 2)
    drawFace(face, marker, size)
    face.restore()
    if (face.isContextLost()) throw new MarkerBufferError('序号标记缓冲已丢失，请重试')
    ctx.drawImage(canvas, -diameter / 2, -diameter / 2, diameter, diameter)
  } catch (error) {
    // Don't keep a lost context or a partial drawing state for the next attempt.
    scratch = undefined
    throw error
  }
}

function drawFace(ctx: CanvasRenderingContext2D, marker: Marker, diameter: number) {
  ctx.save()
  ctx.fillStyle = marker.color
  ctx.beginPath()
  ctx.arc(0, 0, diameter / 2, 0, 2 * Math.PI)
  ctx.fill()
  const label = String(marker.number)
  // Measure a reference size and centre the visible ink rather than the advance box.
  ctx.font = 'bold 100px Arial, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(label)
  const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
  const scale = diameter * Math.min(0.78 / Math.max(1, width), 0.54 / Math.max(1, height))
  ctx.scale(scale, scale)
  ctx.fillStyle = markerTextColor(marker.color)
  ctx.fillText(
    label,
    (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
    (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
  )
  ctx.restore()
}
