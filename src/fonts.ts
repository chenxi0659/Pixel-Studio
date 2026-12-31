import catalog from './fontCatalog.json' with { type: 'json' }
import type { Project } from './model'

export const fonts = catalog
const byName = new Map(fonts.map((font) => [font.family, font]))
const loaded = new Map<string, Promise<void>>()
const fallbacks = ['Inter', 'Noto Sans SC']
const alias = (family: string) => 'PixelStudio ' + family

export function weights(family: string) {
  const font = byName.get(family)
  return font
    ? Array.from({ length: 1 + (font.max - font.min) / 100 }, (_, i) => font.min + 100 * i)
    : [400, 700]
}
export function fontStack(family: string) {
  // Do not interpret names embedded in an imported project as CSS.
  const safe = family.replace(/["\\\r\n]/g, '')
  if (!byName.has(family)) return `"${safe}", "Microsoft YaHei", sans-serif`
  return (
    [...new Set([family, ...fallbacks])].map((name) => `"${alias(name)}"`).join(', ') +
    ', "Microsoft YaHei", sans-serif'
  )
}
function load(family: string) {
  const font = byName.get(family)!
  let ready = loaded.get(family)
  if (!ready) {
    const weight = font.min === font.max ? String(font.min) : font.min + ' ' + font.max
    const face = new FontFace(alias(family), 'url("/fonts/' + font.file + '")', { weight })
    ready = face
      .load()
      .then((face) => {
        document.fonts.add(face)
      })
      .catch(() => {
        loaded.delete(family)
        throw Error('无法加载内置字体「' + font.label + '」，请检查安装文件')
      })
    loaded.set(family, ready)
  }
  return ready
}
export async function ensureFont(family: string) {
  if (!byName.has(family) || typeof document === 'undefined') return
  await Promise.all([family, ...fallbacks].map(load))
}
export async function ensureProjectFonts(project: Project) {
  const families = new Set(project.layers.flatMap((l) => (l.text ? [l.text.fontFamily] : [])))
  await Promise.all([...families].map(ensureFont))
}
