export type RGB = readonly [number, number, number]

function checkColor(rgb: RGB) {
  if (!Array.isArray(rgb) || rgb.length !== 3) throw Error('马赛克颜色需要三个通道')
  for (const value of rgb) {
    if (!Number.isFinite(value) || value < 0 || value > 255)
      throw Error('马赛克颜色通道应在 0–255 之间')
  }
}

/** Match in row order without allocating a cell × photo distance matrix. */
export function matchTiles(
  colors: readonly RGB[],
  target: readonly (RGB | null)[],
  columns: number,
  strength: number,
  maxUses: number,
): Int32Array {
  if (colors.length < 1 || colors.length > 500) throw Error('请选择 1–500 张马赛克照片')
  if (target.length > 16384 || !Number.isInteger(columns) || columns < 1 || columns > 16384)
    throw Error('马赛克列数或总格数超出范围，最多 16384 格')
  if (!Number.isFinite(strength) || strength < 0 || strength > 100)
    throw Error('颜色匹配强度应在 0–100 之间')
  if (!Number.isInteger(maxUses) || maxUses < 0 || maxUses > 16384)
    throw Error('每张照片的使用上限应为 0–16384 的整数')

  for (const color of colors) checkColor(color)
  let cells = 0
  for (const color of target) {
    if (color === null) continue
    checkColor(color)
    cells++
  }
  const count = colors.length
  const limit = maxUses || target.length
  if (cells > count * limit)
    throw Error(
      `照片数量不足：需要填充 ${cells} 格，当前最多填充 ${count * limit} 格。请增加照片、提高使用上限或降低密度。`,
    )

  const result = new Int32Array(target.length).fill(-1)
  const uses = new Uint16Array(count)
  // Compare weighted squared RGB error with usage relative to a uniform share.
  // Scale both terms into the same range without dividing in the hot loop.
  const colorWeight = strength * Math.max(1, cells / count)
  const useWeight = (100 - strength) * 9 * 255 * 255
  let start = 0
  let assigned = 0
  for (let i = 0; i < target.length; i++) {
    const cell = target[i]
    if (cell === null) continue
    const left = i % columns ? result[i - 1] : -1
    const above = i >= columns ? result[i - columns] : -1
    let best = -1
    let score = Infinity
    let repeats = Infinity
    // Rotate equal candidates to avoid repeatedly favouring the first photo.
    for (let j = 0; j < count; j++) {
      const k = (start + j) % count
      if (uses[k] >= limit) continue
      const photo = colors[k]
      const r = photo[0] - cell[0]
      const g = photo[1] - cell[1]
      const b = photo[2] - cell[2]
      const cost = (2 * r * r + 4 * g * g + 3 * b * b) * colorWeight + uses[k] * useWeight
      if (cost > score) continue
      const adjacent = Number(k === left) + Number(k === above)
      if (cost === score && (adjacent > repeats || (adjacent === repeats && uses[k] >= uses[best])))
        continue
      best = k
      score = cost
      repeats = adjacent
      // At zero strength only the least-used tier is eligible. Every full
      // rotation uses each photo once, so a neighbour-free minimum wins.
      if (strength === 0 && !adjacent && uses[k] === Math.floor(assigned / count)) break
    }
    // Every earlier non-empty cell consumed exactly one available slot.
    result[i] = best
    uses[best]++
    assigned++
    start = (best + 1) % count
  }
  return result
}
