import type { PresetSlot } from '../model'
import { presetCatalog } from './presetCatalog'
import { validateSlots } from './presetFrames'
import { columns, partitionSlots, rows, type Partition } from './presetPartition'
import { checkSize } from './size'

export interface PresetLayout {
  readonly id: string
  readonly name: string
  readonly slots: PresetSlot[]
}

// Distribute incomplete rows throughout the layout, with no empty cells at the end.
function grid(count: number, bands: number, horizontal: boolean) {
  const outer = horizontal ? rows : columns
  const inner = horizontal ? columns : rows
  const boundary = (i: number) => Math.round((i * count) / bands)
  return outer(
    ...Array.from({ length: bands }, (_, i) => {
      const cells = boundary(i + 1) - boundary(i)
      return inner(...Array<number>(cells).fill(1))
    }),
  )
}

// Reserving a trailing gap for each cell turns packing into integer division.
const capacity = (length: number, gap: number) => Math.floor((length + gap) / (1 + gap))

// Score both orientations before building any trees. In a partial grid, one
// extra cell in the busiest band can make a large difference to the short edge.
function grids(count: number, width: number, height: number, gap: number) {
  const options = []
  for (const horizontal of [true, false]) {
    const along = horizontal ? width : height
    const across = horizontal ? height : width
    const min = Math.ceil(count / capacity(along, gap))
    const max = Math.min(count, capacity(across, gap))
    for (let n = min; n <= max; n++) {
      const band = (across + gap) / n - gap
      const narrow = Math.floor((along + gap) / Math.ceil(count / n)) - gap
      const wide = Math.ceil((along + gap) / Math.floor(count / n)) - gap
      const short = Math.min(Math.floor(band), narrow)
      const ratio = Math.max(wide / Math.floor(band), Math.ceil(band) / narrow)
      options.push({ horizontal, n, short, ratio })
    }
  }
  return options.sort((a, b) => b.short - a.short || a.ratio - b.ratio)
}

type Offer = (key: string, name: string, tree: Partition) => void

function dynamic(count: number, width: number, height: number, gap: number, offer: Offer) {
  const options = grids(count, width, height, gap)
  if (!options.length) return
  const taken = { rows: 0, cols: 0 }
  for (const { horizontal, n } of options) {
    const key = horizontal ? 'rows' : 'cols'
    if (taken[key] >= 3) continue
    taken[key]++
    const name = horizontal ? `均衡横排 · ${n} 行` : `均衡竖排 · ${n} 列`
    offer(`${key}-${n}`, name, grid(count, n, horizontal))
  }

  // The cover gets two fifths after the gap, unless the remaining photos
  // require more room. Rank the grid in that actual remainder, not the board.
  for (const top of [false, true]) {
    const available = (top ? height : width) - gap
    const bands = Math.ceil((count - 1) / capacity(top ? width : height, gap))
    const minimum = bands * (gap + 1) - gap
    if (minimum >= available) continue
    const rest = Math.max(minimum, Math.round((available * 3) / 5))
    const [best] = grids(count - 1, top ? width : rest, top ? rest : height, gap)
    const group = { ...grid(count - 1, best.n, best.horizontal), weight: 3 }
    if (top) offer('top', '顶部封面', rows(2, group))
    else offer('left', '左侧封面', columns(2, group))
  }
  offer('strip-x', '横向长卷', grid(count, 1, true))
  offer('strip-y', '纵向长卷', grid(count, 1, false))
}

/** Each candidate owns its frames. IDs and picture order do not affect geometric equality. */
export function presetLayouts(
  count: number,
  width: number,
  height: number,
  gap = 0,
): PresetLayout[] {
  checkSize(width, height)
  if (!Number.isInteger(count) || count < 2 || count > 100) throw Error('预设需要 2–100 张图片')
  if (!Number.isInteger(gap) || gap < 0 || gap > 512) throw Error('间距须为 0–512 的整数')
  const layouts: PresetLayout[] = []
  const seen = new Set<string>()
  const offer: Offer = (key, name, tree) => {
    const slots = partitionSlots(tree, width, height, gap)
    if (!slots) return
    if (slots.length !== count) throw Error('预设窗口数量不匹配')
    const geometry = slots
      .map(({ frame: f }) => `${f.left},${f.top},${f.right},${f.bottom}`)
      .sort()
      .join(';')
    if (seen.has(geometry)) return
    validateSlots(slots)
    layouts.push({ id: `preset-${count}-${key}`, name, slots })
    seen.add(geometry)
  }
  if (count <= 10) {
    presetCatalog[count].forEach(([name, tree], i) => offer(`base-${i + 1}`, name, tree))
  } else {
    dynamic(count, width, height, gap, offer)
  }
  if (!layouts.length) throw Error('布局范围放不下全部窗口，请减小间距或减少图片数量')
  return layouts
}
