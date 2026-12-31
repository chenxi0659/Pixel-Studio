import { expect, it } from 'vitest'
import { contourPoints } from './contour'

for (const mode of ['heart', 'star'] as const) {
  const min = mode === 'heart' ? 8 : 10
  it(mode + ' rejects unsupported counts before allocating a path', () => {
    for (const count of [min - 1, 10.5, 101, NaN, Infinity])
      expect(() => contourPoints(mode, count)).toThrow(`${min}–100 张图片`)
  })

  it(mode + ' fits unit squares without overlap for every supported count', () => {
    for (let count = min; count <= 100; count++) {
      const path = contourPoints(mode, count)
      expect(path).toHaveLength(count)
      expect(Math.min(...path.map((p) => p.x))).toBe(0)
      expect(Math.min(...path.map((p) => p.y))).toBe(0)
      let closest = Infinity
      for (const [i, p] of path.entries()) {
        for (const q of path.slice(i + 1)) {
          const spacing = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))
          closest = Math.min(closest, spacing)
        }
      }
      expect(closest).toBeCloseTo(1, 10)
    }
  })
}

it('keeps both heart landmarks and follows the right lobe first', () => {
  for (const n of [8, 9, 23, 100]) {
    const path = contourPoints('heart', n)
    const notch = path[0]
    const tip = path[Math.ceil(n / 2)]
    expect(tip.x).toBe(notch.x)
    expect(tip.y).toBe(Math.max(...path.map((p) => p.y)))
    expect(notch.y).toBeGreaterThan(0)
    expect(path[1].x).toBeGreaterThan(notch.x)
    expect(path.at(-1)!.x).toBeLessThan(notch.x)
  }
})

it('keeps the five peaks and five valleys when the edge counts are unequal', () => {
  for (const count of [10, 11, 17, 21, 99]) {
    const path = contourPoints('star', count)
    expect(path[0].y).toBe(0)
    const corners = path.flatMap((p, i) => {
      const a = path[(i + count - 1) % count]
      const b = path[(i + 1) % count]
      const turn = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)
      return Math.abs(turn) > 1e-8 ? [Math.sign(turn)] : []
    })
    expect(corners).toEqual([1, -1, 1, -1, 1, -1, 1, -1, 1, -1])
  }
})

it('shares stroke junctions and covers every valid glyph count without collisions', () => {
  for (const glyph of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    let accepted = 0
    for (let n = 2; n <= 100; n++) {
      let pts
      try {
        pts = contourPoints('glyph', n, { glyph })
      } catch (error) {
        expect(String(error)).toContain('张图片')
        expect(accepted).toBe(0)
        continue
      }
      accepted++
      if (pts.length !== n || pts.some((p) => !Number.isFinite(p.x + p.y)))
        throw Error(glyph + ' ' + n)
      for (let i = 0; i < n; i++)
        for (let j = 0; j < i; j++) {
          if (Math.max(Math.abs(pts[i].x - pts[j].x), Math.abs(pts[i].y - pts[j].y)) < 1 - 1e-8)
            throw Error(glyph + ' collision ' + n)
        }
    }
    expect(accepted).toBeGreaterThanOrEqual(81)
  }
})

it('closes concave paths, keeps the first corner and rejects invalid custom boundaries', () => {
  const a = { x: 0, y: 0 },
    b = { x: 1, y: 0 },
    c = { x: 1, y: 1 },
    d = { x: 0, y: 1 }
  const custom = (vertices: (typeof a)[], count = 12) =>
    contourPoints('custom', count, { vertices })
  const concave = [a, b, c, { x: 0.5, y: 0.5 }, d]
  expect(custom(concave)).toHaveLength(12)
  expect(custom([a, b, c, d], 4)).toEqual([a, b, c, d])
  expect(custom([a, b, c, d], 8)[7]).toEqual({ x: 0, y: 1 })
  for (const bad of [
    [a, b],
    [a, b, c, a],
    [a, c, b, d],
    [b, a, { x: 0.4, y: 0 }, d],
    [a, b, { x: NaN, y: 1 }],
    [a, b, { x: 0, y: 1.1 }],
    [a, b, { x: 0.7, y: 0 }],
    Array(33).fill(a),
  ]) {
    expect(() => custom(bad)).toThrow()
  }
  expect(() => custom(concave, 4)).toThrow('张图片')
})
