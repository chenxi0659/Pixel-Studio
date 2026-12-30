import type { ArtRecipe, ImageDecoration, Layer, Project } from '../model'

export const artRecipes: readonly { name: string; recipe: ArtRecipe }[] = [
  {
    name: '拍立得',
    recipe: {
      mode: 'stack',
      tilt: 15,
      spread: 60,
      overlap: 50,
      variation: 30,
      frame: 'instant',
      color: '#fffaf0',
      shadow: true,
      tape: false,
    },
  },
  {
    name: '胶片',
    recipe: {
      mode: 'focus',
      tilt: 9,
      spread: 85,
      overlap: 35,
      variation: 18,
      frame: 'film',
      color: '#242327',
      shadow: false,
      tape: false,
    },
  },
  {
    name: '撕纸',
    recipe: {
      mode: 'stack',
      tilt: 23,
      spread: 78,
      overlap: 58,
      variation: 52,
      frame: 'torn',
      color: '#f4e4cb',
      shadow: true,
      tape: true,
    },
  },
]

const fields = Object.keys(artRecipes[0].recipe)

/** Also used on local preferences. Don't persist image references or unrecognised fields. */
export function isArtRecipe(value: unknown): value is ArtRecipe {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (Object.keys(value).length !== fields.length || !fields.every((k) => Object.hasOwn(value, k)))
    return false
  const r = value as Record<string, unknown>
  return (
    (r.mode === 'stack' || r.mode === 'focus') &&
    (r.frame === 'instant' || r.frame === 'film' || r.frame === 'torn') &&
    typeof r.color === 'string' &&
    /^#[0-9a-f]{6}$/i.test(r.color) &&
    typeof r.shadow === 'boolean' &&
    typeof r.tape === 'boolean' &&
    [r.tilt, r.spread, r.overlap, r.variation].every(
      (n, i) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= (i ? 100 : 45),
    )
  )
}

/** Resolve the recipe in board pixels before measuring any of the decorated photos. */
export function stylePhotos(photos: Layer[], board: Project, recipe: ArtRecipe) {
  if (!isArtRecipe(recipe)) throw Error('艺术风格参数无效，请检查相框、颜色和布局')
  const short = Math.min(board.width, board.height)
  const cell = Math.sqrt((board.width * board.height) / photos.length)
  const padding = Math.max(1, Math.round(Math.min(short * 0.03, cell * 0.08)))
  const decoration: Partial<ImageDecoration> = {
    artFrame: recipe.frame,
    ...(recipe.tape && { tape: true }),
    padding,
    background: 'solid',
    backgroundColor: recipe.color.toLowerCase(),
    shadow: recipe.shadow,
    ...(recipe.shadow && {
      shadowOpacity: 28,
      shadowY: Math.round(padding * 0.3),
      shadowBlur: Math.min(60, Math.round(padding * 0.45)),
    }),
  }
  return photos.map((photo) => ({ ...photo, decoration: { ...decoration } }))
}
