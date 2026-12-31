import { glyphPaths } from './glyph'
import type { CollageOptions } from '../model'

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

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}
function intersects(a: Point, b: Point, c: Point, d: Point) {
  for (const axis of ['x', 'y'] as const) {
    if (
      Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
      Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])
    )
      return false
  }
  return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0
}

function polygon(vertices: readonly Point[]) {
  const n = vertices.length
  if (n < 3 || n > 32) throw Error('请依次添加 3–32 个顶点，轮廓会自动闭合')
  for (const p of vertices) {
    if (![p.x, p.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
      throw Error('顶点超出绘制范围')
  }
  let area = 0
  for (const [i, a] of vertices.entries()) {
    const b = vertices[(i + 1) % n]
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.01) throw Error('相邻顶点过近，请撤回后重新选点')
    area += a.x * b.y - a.y * b.x
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (intersects(a, b, vertices[j], vertices[(j + 1) % n]))
        throw Error('轮廓不能交叉或重叠，请按边缘顺序选点')
    }
  }
  if (Math.abs(area) < 0.0001) throw Error('轮廓面积过小，请拉开顶点')
  return [[...vertices, vertices[0]]]
}

// Keep every corner and share stroke junctions. Divide the longest remaining
// interval first, then space photos evenly along each original segment.
function sample(paths: Point[][], count: number) {
  const anchors = new Set(paths.flat().map((p) => p.x + ',' + p.y))
  if (!Number.isInteger(count) || count < anchors.size || count > 100)
    throw Error('此轮廓需要 ' + anchors.size + '–100 张图片，已选 ' + count + ' 张')
  const edges = paths.flatMap((path) =>
    path.slice(1).map((b, i) => {
      const a = path[i]
      return { a, b, length: Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)), parts: 1 }
    }),
  )
  for (let i = anchors.size; i < count; i++) {
    const edge = edges.reduce((best, e) =>
      e.length / e.parts > best.length / best.parts ? e : best,
    )
    edge.parts++
  }
  const points: Point[] = []
  function anchor(p: Point) {
    if (anchors.delete(p.x + ',' + p.y)) points.push(p)
  }
  for (const { a, b, parts } of edges) {
    anchor(a)
    for (let i = 1; i < parts; i++)
      points.push({ x: a.x + ((b.x - a.x) * i) / parts, y: a.y + ((b.y - a.y) * i) / parts })
    anchor(b)
  }
  return points
}

export function contourPoints(
  mode: 'heart' | 'star' | 'glyph' | 'custom',
  count: number,
  options: Pick<CollageOptions, 'glyph' | 'vertices'> = {},
) {
  if (mode === 'glyph') return normalize(sample(glyphPaths(options.glyph ?? '8'), count))
  if (mode === 'custom') return normalize(sample(polygon(options.vertices ?? []), count))
  const min = mode === 'heart' ? 8 : 10
  if (!Number.isInteger(count) || count < min || count > 100)
    throw Error(`${mode === 'heart' ? '爱心' : '星形'}轮廓需要 ${min}–100 张图片`)
  return normalize(mode === 'heart' ? heart(count) : star(count))
}

function normalize(points: Point[]) {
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
  if (!Number.isFinite(step) || step <= 1e-8) throw Error('轮廓点位过近，请调整形状')
  return points.map((p) => ({ x: (p.x - left) / step, y: (p.y - top) / step }))
}
