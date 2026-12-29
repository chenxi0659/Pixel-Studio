import { compositeSurface } from './compositeSurface'
import { fitPresetPicture } from './core/preset'
import type { Layer, PresetFrame, PresetMask, PresetWindow } from './model'

type Picture = PresetWindow['image']
type Part = { clip: Path2D; content: Picture | string }

/** The caller has already positioned the dynamic window union at its centre. */
export function drawPreset(
  target: CanvasRenderingContext2D,
  layer: Layer,
  preset: PresetMask,
  drawPicture: (ctx: CanvasRenderingContext2D, image: Picture) => void,
) {
  const { background, backgroundFrame, windows, scale } = preset
  const matrix = target
    .getTransform()
    .translate(preset.x - layer.x, preset.y - layer.y)
    .scale(scale)
  const parts: Part[] = []
  let left = target.canvas.width,
    top = target.canvas.height,
    right = 0,
    bottom = 0

  function add(frame: PresetFrame, content: Picture | string) {
    if (typeof content !== 'string' && (!content.visible || !content.opacity)) return
    // Snap each shared edge in output space. Independent antialiased clips would
    // show the background through two adjacent opaque windows at fractional zoom.
    const x = (u: number) => Math.round(matrix.a * u + matrix.e)
    const y = (v: number) => Math.round(matrix.d * v + matrix.f)
    const l = Math.max(0, x(frame.left))
    const t = Math.max(0, y(frame.top))
    const r = Math.min(target.canvas.width, x(frame.right))
    const b = Math.min(target.canvas.height, y(frame.bottom))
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
    add(backgroundFrame, fitPresetPicture(background.image, backgroundFrame))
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
        ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
        ctx.translate(content.x, content.y)
        ctx.rotate((content.rotation * Math.PI) / 180)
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
