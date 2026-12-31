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
