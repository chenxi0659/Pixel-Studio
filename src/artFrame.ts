type Photo = { width: number; height: number; radius: number }

export function addInstantFrame(path: Path2D, photo: Photo, padding: number) {
  const rim = padding / 3
  path.roundRect(
    -photo.width / 2 - rim,
    -photo.height / 2 - rim,
    photo.width + 2 * rim,
    photo.height + rim + padding,
    photo.radius ? photo.radius + rim : 0,
  )
}

/** Punch paired sprocket holes, keeping a complete pair at the centre even on short strips. */
export function perforate(outline: Path2D, photo: Photo, padding: number) {
  const { width, height, radius } = photo
  const holes = new Path2D()
  const x = (width + padding) / 2
  const halfWidth = padding * 0.25
  const halfHeight = padding * 0.34
  // Leave a tenth of the padding between each outer corner of a hole and the curved rim.
  const reach = Math.sqrt((radius + padding) ** 2 - (radius + 0.85 * padding) ** 2)
  const end = height / 2 - radius + reach - halfHeight
  const pairs = Math.min(96, Math.floor(end / (1.25 * padding)))
  const pitch = pairs ? end / pairs : 0
  for (let i = -pairs; i <= pairs; i++) {
    for (const centre of [-x, x]) {
      holes.roundRect(
        centre - halfWidth,
        i * pitch - halfHeight,
        2 * halfWidth,
        2 * halfHeight,
        padding * 0.11,
      )
    }
  }
  // Reflection reverses the winding of the symmetric pairs. This lets the same
  // nonzero fill both cut out the holes and union the tape with the cast shadow.
  const paper = new Path2D(outline)
  paper.addPath(holes, { a: -1 })
  return paper
}

/** Vary the paper's reach along the normals of the rounded photo, never into the photo. */
export function addTornFrame(path: Path2D, photo: Photo, padding: number) {
  const { width, height, radius } = photo
  const x = width / 2 - radius
  const y = height / 2 - radius
  const corners = [
    [x, -y],
    [x, y],
    [-x, y],
    [-x, -y],
  ]
  // Fixed sequence in layer space: no change on repaint, zoom, sampling or export.
  let seed = 0x79436d1b
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  let depth = 0.5
  function fibre(cx: number, cy: number, angle: number) {
    depth += 0.4 * (random() - depth)
    const reach = radius + padding * (0.32 + 0.32 * depth + 0.36 * random())
    path.lineTo(cx + reach * Math.cos(angle), cy + reach * Math.sin(angle))
  }
  // At the maximum radius (512) and minimum padding (1) even the longest
  // corner chord cuts less than 0.04 px into the 0.32 px reserve.
  const arc = Math.min(64, Math.ceil((3 * (radius + padding)) / padding))
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[(i + 3) % 4]
    const [bx, by] = corners[i]
    const angle = ((i - 1) * Math.PI) / 2
    const steps = Math.min(256, Math.ceil(Math.hypot(bx - ax, by - ay) / (0.2 * padding)))
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.15 + 0.7 * random()) / steps
      fibre(ax + (bx - ax) * t, ay + (by - ay) * t, angle)
    }
    for (let j = steps ? 0 : 1; j <= arc; j++) fibre(bx, by, angle + (j * Math.PI) / (2 * arc))
  }
  path.closePath()
}

/** A short, slightly tilted strip with torn ends. Its full height fits above the photo. */
export function paperTape(photo: Photo, padding: number) {
  const centre = -(photo.height + padding) / 2
  const depth = 0.33 * padding
  const maxRise = 0.11 * padding
  // At the highest tip, keep both ends inside the rounded padding used by
  // visibleBounds. Otherwise a rotated circular photo can lose a corner of tape.
  const inset = padding / 2 - depth - maxRise
  const reach = Math.sqrt(inset * (2 * (photo.radius + padding) - inset))
  const half = Math.min(
    3 * padding,
    0.24 * photo.width + 0.16 * padding,
    photo.width / 2 - photo.radius + reach,
  )
  const rise = Math.min(maxRise, 0.05 * half)
  const notch = 0.09 * padding
  const path = new Path2D()
  path.moveTo(-half, centre + rise - depth)
  for (const side of [1, -1]) {
    for (let i = 0; i <= 10; i++) {
      const x = half - (i % 2) * notch
      path.lineTo(side * x, centre + side * ((i / 5 - 1) * depth - rise))
    }
  }
  path.closePath()
  return {
    path,
    paint(ctx: CanvasRenderingContext2D) {
      ctx.save()
      ctx.clip(path)
      ctx.transform(1, -rise / half, 0, 1, 0, centre)
      const paper = ctx.createLinearGradient(0, -depth, 0, depth)
      paper.addColorStop(0, '#ffedc3e6')
      paper.addColorStop(0.18, '#f1c886d9')
      paper.addColorStop(0.87, '#e7b96ad9')
      paper.addColorStop(1, '#c18d49de')
      ctx.fillStyle = paper
      ctx.fillRect(-half, -padding, half * 2, padding * 2)
      ctx.transform(1, 0, -0.6, 1, 0, 0)
      ctx.fillStyle = '#fff9df55'
      for (let i = -4; i <= 4; i++)
        ctx.fillRect((i * 0.8 - 0.15) * padding, -padding, 0.3 * padding, 2 * padding)
      ctx.restore()
    },
  }
}
