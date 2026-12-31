import { expect, it } from 'vitest'
import { glyphPaths } from './glyph'

type Point = { x: number; y: number }
const key = (p: Point) => [p.x, p.y].join(',')
const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)

function inside(a: Point, b: Point, p: Point) {
  return side(a, b, p) === 0 && (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) < 0
}

for (const glyph of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  it(glyph + ' has explicit junctions, distinct edges and the expected holes', () => {
    const paths = glyphPaths(glyph)
    expect(glyphPaths(glyph.toLowerCase())).toEqual(paths)
    const points = paths.flat()
    const vertices = new Set(points.map(key))
    expect(vertices.size).toBeLessThanOrEqual(16)
    for (const [axis, extent] of [
      ['x', 4],
      ['y', 6],
    ] as const) {
      const coords = points.map((p) => p[axis])
      expect(Math.min(...coords)).toBe(0)
      expect(Math.max(...coords)).toBe(extent)
    }
    const edges = paths.flatMap((path) => path.slice(1).map((b, i) => [path[i], b]))
    const seen = new Set<string>()
    for (const [i, [a, b]] of edges.entries()) {
      expect(key(a)).not.toBe(key(b))
      seen.add([key(a), key(b)].sort().join(':'))
      expect(points.some((p) => inside(a, b, p))).toBe(false)
      for (const [c, d] of edges.slice(i + 1)) {
        const crossed = side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
        expect(crossed).toBe(false)
      }
    }
    expect(seen.size).toBe(edges.length)
    const connected = new Set([key(points[0])])
    for (let pass = 0; pass < edges.length; pass++) {
      for (const [a, b] of edges) {
        if (connected.has(key(a))) connected.add(key(b))
        if (connected.has(key(b))) connected.add(key(a))
      }
    }
    expect(connected).toEqual(vertices)
    // A connected planar graph has E - V + 1 bounded faces.
    const holes = '8B'.includes(glyph) ? 2 : '0469ADOPQR'.includes(glyph) ? 1 : 0
    expect(edges.length - vertices.size + 1).toBe(holes)
  })
}

it('rejects multiple glyphs and non-ASCII lookalikes', () => {
  for (const value of ['', '10', 'ab', '１', 'ſ', '中', ' ', 'X\n'])
    expect(() => glyphPaths(value)).toThrow('数字')
})

it('does not share mutable vertices between layouts', () => {
  glyphPaths('A')[0][0].x = 900
  expect(glyphPaths('A')[0][0].x).toBe(0)
})
