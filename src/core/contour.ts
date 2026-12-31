type Point = { x: number; y: number }

// Half a heart: a unit circular lobe followed by its 45° tangent to the tip.
// Split odd counts between the halves so both the notch and tip stay occupied.
function heart(count: number): Point[] {
  const cx = Math.sqrt(3) / 2
  const start = (-5 * Math.PI) / 6
  const arc = Math.PI / 4 - start
  const tip = cx + Math.SQRT2
  const length = arc + (cx + Math.SQRT1_2) * Math.SQRT2
  const half = Math.ceil(count / 2)
  return Array.from({ length: count }, (_, i) => {
    if (!i) return { x: 0, y: -0.5 }
    if (i === half) return { x: 0, y: tip }
    const right = i < half
    const distance = length * (right ? i / half : (count - i) / (count - half))
    const run = (length - distance) * Math.SQRT1_2
    const x = distance < arc ? cx + Math.cos(start + distance) : run
    const y = distance < arc ? Math.sin(start + distance) : tip - run
    return { x: right ? x : -x, y }
  })
}

function star(count: number): Point[] {
  const vertices = Array.from({ length: 10 }, (_, i) => {
    const angle = (i * Math.PI) / 5
    const radius = i % 2 ? 0.52 : 1
    return { x: radius * Math.sin(angle), y: -radius * Math.cos(angle) }
  })
  const points: Point[] = []
  vertices.forEach((from, i) => {
    const to = vertices[(i + 1) % 10]
    // All edges are equal. Round cumulative arc lengths to retain every corner.
    const segments = Math.round(((i + 1) * count) / 10) - points.length
    for (let j = 0; j < segments; j++) {
      const t = j / segments
      points.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
    }
  })
  return points
}

/** Clockwise centres, in units of the minimum axis-aligned square spacing. */
export function contourPoints(mode: 'heart' | 'star', count: number): Point[] {
  const min = mode === 'heart' ? 8 : 10
  if (!Number.isInteger(count) || count < min || count > 100)
    throw Error(`${mode === 'heart' ? '爱心' : '星形'}轮廓需要 ${min}–100 张图片`)
  const points = mode === 'heart' ? heart(count) : star(count)
  const left = Math.min(...points.map((p) => p.x))
  const top = Math.min(...points.map((p) => p.y))
  // Across a sharp corner the closest pair need not be consecutive.
  let step = Infinity
  for (const [i, p] of points.entries()) {
    for (let j = 0; j < i; j++) {
      const q = points[j]
      step = Math.min(step, Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)))
    }
  }
  return points.map((p) => ({ x: (p.x - left) / step, y: (p.y - top) / step }))
}
