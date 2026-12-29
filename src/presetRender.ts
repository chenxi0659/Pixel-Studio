import { compositeSurface } from './compositeSurface'
import { rotation } from './core/bounds'
import { fitPresetBackground } from './core/preset'
import type { Layer, PresetFrame, PresetMask, PresetWindow } from './model'

type Picture = PresetWindow['image']
type Part = { clip: Path2D; content: Picture | string }
export type BoardTransform = Pick<DOMMatrixReadOnly, 'a' | 'd' | 'e' | 'f'>

// Canvas may round translations to float32. Project local coordinates before
// handing them to Canvas so a distant control box cannot move a fixed background.
function projection(preset: PresetMask, board: BoardTransform) {
  return {
    a: board.a * preset.scale,
    d: board.d * preset.scale,
    x: (u: number) => board.a * (preset.x + preset.scale * u) + board.e,
    y: (v: number) => board.d * (preset.y + preset.scale * v) + board.f,
  }
}

// Canvas can antialias both drawImage and the picture's own crop. Align the
// rectangular picture frame to the window pixel grid, independent of the size
// of that window (resizing it must only change the outer clip).
function positionPicture(
  ctx: CanvasRenderingContext2D,
  matrix: ReturnType<typeof projection>,
  image: Picture,
) {
  const { cos, sin } = rotation(image.rotation)
  let { a, d } = matrix
  let x = matrix.x(image.x)
  let y = matrix.y(image.y)
  if (image.rotation % 90 === 0) {
    const w = cos ? image.width : image.height
    const h = cos ? image.height : image.width
    const left = Math.round(matrix.x(image.x - w / 2))
    const top = Math.round(matrix.y(image.y - h / 2))
    const right = Math.round(matrix.x(image.x + w / 2))
    const bottom = Math.round(matrix.y(image.y + h / 2))
    if (right > left && bottom > top) {
      x = (left + right) / 2
      y = (top + bottom) / 2
      a = (right - left) / w
      d = (bottom - top) / h
    }
  }
  ctx.transform(a * cos, d * sin, -a * sin, d * cos, x, y)
}

/** Direct callers of drawLayer position the context at the layer centre. */
export function boardFromCentre(ctx: CanvasRenderingContext2D, layer: Layer): BoardTransform {
  const { a, d, e, f } = ctx.getTransform()
  return { a, d, e: e - a * layer.x, f: f - d * layer.y }
}

export function drawPreset(
  target: CanvasRenderingContext2D,
  board: BoardTransform,
  preset: PresetMask,
  drawPicture: (ctx: CanvasRenderingContext2D, image: Picture) => void,
) {
  const { background, backgroundFrame, windows } = preset
  const matrix = projection(preset, board)
  const parts: Part[] = []
  let left = target.canvas.width,
    top = target.canvas.height,
    right = 0,
    bottom = 0

  function add(frame: PresetFrame, content: Picture | string) {
    if (typeof content !== 'string' && (!content.visible || !content.opacity)) return
    // Snap each shared edge in output space. Independent antialiased clips would
    // show the background through two adjacent opaque windows at fractional zoom.
    const l = Math.max(0, Math.round(matrix.x(frame.left)))
    const t = Math.max(0, Math.round(matrix.y(frame.top)))
    const r = Math.min(target.canvas.width, Math.round(matrix.x(frame.right)))
    const b = Math.min(target.canvas.height, Math.round(matrix.y(frame.bottom)))
    if (l >= r || t >= b) return
    const clip = new Path2D()
    clip.rect(l, t, r - l, b - t)
    parts.push({ clip, content })
    left = Math.min(left, l)
    top = Math.min(top, t)
    right = Math.max(right, r)
    bottom = Math.max(bottom, b)
  }

  if (background.kind === 'solid') add(backgroundFrame, background.color)
  if (background.kind === 'image' && background.image.visible && background.image.opacity)
    add(backgroundFrame, fitPresetBackground(preset, background.image))
  for (const { frame, image } of windows) add(frame, image)
  if (!parts.length) return

  function paint(ctx: CanvasRenderingContext2D, dx: number, dy: number) {
    for (const { clip, content } of parts) {
      ctx.save()
      try {
        ctx.setTransform(1, 0, 0, 1, -dx, -dy)
        if (typeof content === 'string') {
          ctx.fillStyle = content
          ctx.fill(clip)
          continue
        }
        ctx.clip(clip)
        positionPicture(ctx, matrix, content)
        ctx.globalAlpha = content.opacity
        drawPicture(ctx, content)
      } finally {
        ctx.restore()
      }
    }
  }

  if (target.globalAlpha === 1) return paint(target, 0, 0)
  const bounds = { left, top, width: right - left, height: bottom - top }
  compositeSurface(target, bounds, '预设蒙版', (ctx) => paint(ctx, left, top))
}
