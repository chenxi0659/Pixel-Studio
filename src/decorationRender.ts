import { addInstantFrame, addTornFrame, paperTape, perforate } from './artFrame'
import { compositeSurface } from './compositeSurface'
import type { ImageDecoration } from './model'

type Size = { width: number; height: number }
type Frame = Size & { radius: number }
type Shadow = {
  x: number
  y: number
  sigma: number
  color: string
  opacity: number
}

export function decorationBufferBounds(
  canvas: Size,
  frame: Size,
  matrix: Pick<DOMMatrix, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>,
  shadow?: Pick<Shadow, 'x' | 'y' | 'sigma'>,
) {
  const { a, b, c, d, e, f } = matrix
  const halfWidth = (Math.abs(a) * frame.width + Math.abs(c) * frame.height) / 2
  const halfHeight = (Math.abs(b) * frame.width + Math.abs(d) * frame.height) / 2
  const offsetX = shadow ? a * shadow.x + c * shadow.y : 0
  const offsetY = shadow ? b * shadow.x + d * shadow.y : 0
  const blurExtent = (shadow?.sigma ?? 0) * 3
  // The additional pixel keeps antialiased shape edges inside the buffer.
  const left = Math.max(0, Math.floor(e - halfWidth + Math.min(0, offsetX - blurExtent)) - 1)
  const top = Math.max(0, Math.floor(f - halfHeight + Math.min(0, offsetY - blurExtent)) - 1)
  const right = Math.min(
    canvas.width,
    Math.ceil(e + halfWidth + Math.max(0, offsetX + blurExtent)) + 1,
  )
  const bottom = Math.min(
    canvas.height,
    Math.ceil(f + halfHeight + Math.max(0, offsetY + blurExtent)) + 1,
  )
  return { left, top, width: right - left, height: bottom - top }
}

function addFrame(path: Path2D, frame: Frame) {
  path.roundRect(-frame.width / 2, -frame.height / 2, frame.width, frame.height, frame.radius)
}

function paperOutline(frame: Frame, photo: Frame, { artFrame, padding }: ImageDecoration) {
  const path = new Path2D()
  if (padding && artFrame === 'instant') addInstantFrame(path, photo, padding)
  else if (padding && artFrame === 'torn') addTornFrame(path, photo, padding)
  else {
    addFrame(path, frame)
    if (padding && artFrame === 'film') return perforate(path, photo, padding)
  }
  return path
}

function fillShadow(ctx: CanvasRenderingContext2D, outer: Path2D, shadow: Shadow) {
  ctx.save()
  ctx.translate(shadow.x, shadow.y)
  if (shadow.sigma) ctx.filter = `blur(${shadow.sigma}px)`
  ctx.fillStyle = shadow.color
  ctx.globalAlpha = shadow.opacity
  ctx.fill(outer)
  ctx.restore()

  ctx.save()
  // Clear the part under the frame, including behind transparent image pixels.
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fill(outer)
  ctx.restore()
}

function backgroundPaint(ctx: CanvasRenderingContext2D, frame: Frame, d: ImageDecoration) {
  if (d.background !== 'gradient') return d.backgroundColor
  const angle = (d.gradientAngle * Math.PI) / 180
  const x = Math.cos(angle)
  const y = Math.sin(angle)
  const reach = (Math.abs(x) * frame.width + Math.abs(y) * frame.height) / 2
  const gradient = ctx.createLinearGradient(-x * reach, -y * reach, x * reach, y * reach)
  gradient.addColorStop(0, d.backgroundColor)
  gradient.addColorStop(1, d.gradientColor)
  return gradient
}

function strokeFrame(
  ctx: CanvasRenderingContext2D,
  frame: Frame,
  outer: Path2D,
  d: ImageDecoration,
) {
  const art = d.artFrame && d.padding > 0
  const ring = new Path2D(outer)
  // Preserve the opening guaranteed by layout and preset detachment even where
  // the rim is narrower than the padding or the border surrounds a perforation.
  const inset = art ? Math.max(d.padding, d.borderWidth) : d.borderWidth
  const width = frame.width - 2 * inset
  const height = frame.height - 2 * inset
  if (width > 0 && height > 0)
    addFrame(ring, { width, height, radius: Math.max(0, frame.radius - inset) })
  if (art) {
    ctx.save()
    ctx.clip(ring, 'evenodd')
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2 * d.borderWidth
    ctx.strokeStyle = d.borderColor
    ctx.stroke(outer)
    ctx.restore()
    return
  }
  ctx.fillStyle = d.borderColor
  ctx.fill(ring, 'evenodd')
}

/** Compose in device space so the target opacity applies once for the entire layer. */
export function drawDecoratedImage(
  target: CanvasRenderingContext2D,
  size: Size,
  d: ImageDecoration,
  drawImage: (ctx: CanvasRenderingContext2D) => void,
) {
  const radius = Math.min(d.radius, size.width / 2, size.height / 2)
  const frame = {
    width: size.width + 2 * d.padding,
    height: size.height + 2 * d.padding,
    radius: radius ? radius + d.padding : 0,
  }
  const matrix = target.getTransform()
  const shadow =
    d.shadow && d.shadowOpacity
      ? {
          x: d.shadowX,
          y: d.shadowY,
          // Row lengths recover the output scales even after the layer rotates.
          sigma:
            d.shadowBlur * Math.max(Math.hypot(matrix.a, matrix.c), Math.hypot(matrix.b, matrix.d)),
          color: d.shadowColor,
          opacity: d.shadowOpacity / 100,
        }
      : undefined
  const bounds = decorationBufferBounds(target.canvas, frame, matrix, shadow)
  compositeSurface(target, bounds, '图片装饰', (ctx) => {
    const photo = { width: size.width, height: size.height, radius }
    const outer = paperOutline(frame, photo, d)
    const tape = d.tape && d.padding ? paperTape(photo, d.padding) : undefined
    if (shadow) {
      const silhouette = tape ? new Path2D(outer) : outer
      if (tape) silhouette.addPath(tape.path)
      fillShadow(ctx, silhouette, shadow)
    }
    if (d.background !== 'none') {
      ctx.fillStyle = backgroundPaint(ctx, frame, d)
      ctx.fill(outer)
    }
    drawImage(ctx)
    if (d.borderWidth) strokeFrame(ctx, frame, outer, d)
    tape?.paint(ctx)
  })
}
