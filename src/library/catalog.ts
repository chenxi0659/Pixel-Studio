import type { ArtFrame } from '../model'

export const categories = [
  '胶带',
  '涂鸦贴纸',
  '相框',
  '纸张',
  '自然装饰',
  '纹理效果',
  '文字装饰',
  '印章标记',
] as const

// Applies only to the drawings individually recorded in the reviewed source list.
export const origin = {
  author: 'Pixel Studio 项目内生成（AI 辅助）',
  license: '项目原创图案，无第三方授权条件',
  commercial: true,
  redistribution: true,
  attribution: '无需署名',
  evidence: 'src/library/ORIGIN.md',
} as const

function drawing(
  id: string,
  name: string,
  category: (typeof categories)[number],
  tags: string,
  styles: ArtFrame[],
) {
  return { id, name, category, tags, styles, source: `src/library/drawings/${id}.svg`, ...origin }
}

export type Drawing = ReturnType<typeof drawing>

export const catalog: readonly Drawing[] = [
  drawing('tape-plaid', '杏桃格纹', '胶带', '暖色 格子 纸胶带 手帐', ['torn', 'instant']),
  drawing('tape-wave', '海蓝波纹', '胶带', '蓝色 海洋 纸胶带 夏日', ['instant']),
  drawing('sticker-star', '星芒涂鸦', '涂鸦贴纸', '闪亮 星星 手绘', ['instant']),
  drawing('sticker-sun', '微笑太阳', '涂鸦贴纸', '晴天 夏日 笑脸', ['instant']),
  drawing('frame-film', '胶片边框', '相框', '复古 胶卷 透孔 film', ['film']),
  drawing('frame-print', '拍立得白框', '相框', '照片 即影即有 边框', ['instant']),
  drawing('paper-grid', '方格便笺', '纸张', '便签 笔记 格子', ['torn']),
  drawing('paper-torn', '旧书撕纸', '纸张', '复古 手帐 纸片', ['torn']),
  drawing('nature-fern', '蕨叶', '自然装饰', '绿植 叶子 植物', ['torn']),
  drawing('nature-flower', '雏菊', '自然装饰', '花朵 春天 植物', ['instant', 'torn']),
  drawing('texture-light', '暖色漏光', '纹理效果', '复古 胶片 光晕 漏光纹理', ['film']),
  drawing('texture-dots', '半调网点', '纹理效果', '颗粒 波点 漫画 印刷', ['torn']),
  drawing('word-hello', 'HELLO', '文字装饰', '你好 手写 招呼', ['instant']),
  drawing('word-love', 'LOVE', '文字装饰', '爱 手写 浪漫', ['torn']),
  drawing('stamp-date', '复古日期戳', '印章标记', '胶片 时间 数字 相机', ['film']),
  drawing('stamp-air', '航空邮戳', '印章标记', '旅行 航班 信件 邮票', ['film', 'torn']),
]
