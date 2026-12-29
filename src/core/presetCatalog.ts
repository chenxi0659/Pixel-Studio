import { columns, rows, type Partition } from './presetPartition'

// rowN 横排 N 张，colN 竖排 N 张。分支权重只调整整排在上一级所占的空间。
const row2 = columns(1, 1)
const row3 = columns(1, 1, 1)
const row4 = columns(1, 1, 1, 1)
const row5 = columns(1, 1, 1, 1, 1)
const col2 = rows(1, 1)
const col3 = rows(1, 1, 1)
const col4 = rows(1, 1, 1, 1)
const col5 = rows(1, 1, 1, 1, 1)

function weighted(weight: number, branch: Exclude<Partition, number>): Partition {
  return { ...branch, weight }
}

// 每组保留横排、竖排和紧凑网格，覆盖刚好容纳全部窗口的窄板和大间距组合。
export const presetCatalog: Readonly<
  Record<number, readonly (readonly [name: string, tree: Partition])[]>
> = {
  2: [
    ['左右等分', row2],
    ['上下等分', col2],
    ['左右 2:1', columns(2, 1)],
    ['左右 1:2', columns(1, 2)],
    ['上下 2:1', rows(2, 1)],
    ['上下 1:2', rows(1, 2)],
    ['左右 3:1', columns(3, 1)],
    ['左右 1:3', columns(1, 3)],
    ['上下 3:1', rows(3, 1)],
    ['上下 1:3', rows(1, 3)],
  ],
  3: [
    ['横排三联', row3],
    ['竖排三联', col3],
    ['左侧主图', columns(2, col2)],
    ['右侧主图', columns(col2, 2)],
    ['上方主图', rows(2, row2)],
    ['下方主图', rows(row2, 2)],
    ['中间加宽', columns(1, 2, 1)],
    ['中间加高', rows(1, 2, 1)],
    ['向右渐宽', columns(1, 2, 3)],
    ['向下渐高', rows(1, 2, 3)],
  ],
  4: [
    ['四宫格', rows(row2, row2)],
    ['左大右三', columns(2, col3)],
    ['上大下三', rows(2, row3)],
    ['横向错落', rows(columns(2, 1), columns(1, 2))],
    ['纵向错落', columns(rows(1, 2), rows(2, 1))],
    ['中栏双图', columns(1, weighted(2, col2), 1)],
    ['双图夹层', rows(1, row2, 1)],
    ['左下特写', columns(weighted(2, rows(row2, 2)), 1)],
    ['横排四联', row4],
    ['竖排四联', col4],
  ],
  5: [
    ['上二下三', rows(row2, row3)],
    ['左三右二', columns(col3, col2)],
    ['主图配四格', columns(1, rows(row2, row2))],
    ['底部四连拍', rows(2, row4)],
    ['中央竖幅', columns(col2, 2, col2)],
    ['横幅与对角', rows(columns(2, 1), 2, columns(1, 2))],
    ['杂志头图', rows(weighted(2, columns(2, col2)), columns(1, 2))],
    ['转角阶梯', rows(1, weighted(2, columns(1, weighted(2, rows(row2, 2)))))],
    ['横排五联', row5],
    ['竖排五联', col5],
  ],
  6: [
    ['两行三列', rows(row3, row3)],
    ['三行两列', rows(row2, row2, row2)],
    ['阶梯展台', rows(2, row2, row3)],
    ['封面与侧栏', columns(rows(2, row2), col3)],
    ['中央双幅', rows(row2, weighted(2, columns(1, 2)), row2)],
    ['左侧长幅', columns(1, weighted(2, rows(row3, row2)))],
    ['对角主图', rows(columns(2, col2), columns(col2, 2))],
    ['交错三栏', columns(rows(1, 2), rows(2, 1), rows(1, 2))],
    ['横排六联', columns(1, 1, 1, 1, 1, 1)],
    ['竖排六联', rows(1, 1, 1, 1, 1, 1)],
  ],
  7: [
    ['三行交错', rows(row2, row3, row2)],
    ['上三下四', rows(row3, row4)],
    ['左四右三', columns(col4, col3)],
    ['两翼三联', columns(col3, 2, col3)],
    ['六格与横幅', rows(row3, row3, 2)],
    ['三栏特刊', columns(rows(2, 1), rows(row2, 2), rows(2, 1))],
    ['左上特写', rows(weighted(2, columns(2, rows(1, row2))), row3)],
    ['对角拼贴', columns(rows(2, row2), rows(row3, 2))],
    ['横排七联', columns(1, 1, 1, 1, 1, 1, 1)],
    ['竖排七联', rows(1, 1, 1, 1, 1, 1, 1)],
  ],
  8: [
    ['两行四列', rows(row4, row4)],
    ['四行两列', rows(row2, row2, row2, row2)],
    ['双主图居中', rows(row3, weighted(2, row2), row3)],
    ['头图与双排', rows(2, row3, row4)],
    ['三栏画廊', columns(col2, weighted(2, rows(2, row3)), col2)],
    ['双图与六格', columns(rows(2, 1), weighted(2, rows(row3, row3)))],
    ['错位双页', columns(rows(2, row3), rows(row3, 2))],
    ['阶梯双排', rows(columns(2, col2, 1), columns(1, col2, 2))],
    ['横排八联', columns(1, 1, 1, 1, 1, 1, 1, 1)],
    ['竖排八联', rows(1, 1, 1, 1, 1, 1, 1, 1)],
  ],
  9: [
    ['九宫格', rows(row3, row3, row3)],
    ['上四下五', rows(row4, row5)],
    ['左五右四', columns(col5, col4)],
    ['两侧四联', columns(col4, 2, col4)],
    ['阶梯相册', rows(row2, row3, row4)],
    ['上方全景', rows(2, row4, row4)],
    ['横竖交织', columns(rows(1, 2), rows(row2, 2, row2), rows(2, 1))],
    ['杂志跨页', rows(columns(2, col2, 1), columns(col2, 1, col2))],
    ['横排九联', columns(1, 1, 1, 1, 1, 1, 1, 1, 1)],
    ['竖排九联', rows(1, 1, 1, 1, 1, 1, 1, 1, 1)],
  ],
  10: [
    ['三排交错', rows(row3, row4, row3)],
    ['中栏双主图', columns(col4, weighted(2, col2), col4)],
    ['两行五列', rows(row5, row5)],
    ['五行两列', rows(row2, row2, row2, row2, row2)],
    ['主图与九格', columns(1, weighted(2, rows(row3, row3, row3)))],
    ['上下三联', rows(row3, weighted(2, columns(col2, 2, 1)), row3)],
    ['封面与目录', rows(weighted(2, columns(2, col2)), row3, row4)],
    ['对角双页', columns(rows(2, row2, row2), rows(row2, row2, 2))],
    ['横排十联', columns(1, 1, 1, 1, 1, 1, 1, 1, 1, 1)],
    ['竖排十联', rows(1, 1, 1, 1, 1, 1, 1, 1, 1, 1)],
  ],
}
