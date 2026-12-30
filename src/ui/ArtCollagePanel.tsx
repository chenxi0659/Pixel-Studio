import { useId, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Images, Paintbrush, Shuffle } from 'lucide-react'
import { artRecipes } from '../core/artRecipe'
import { useEditor } from '../core/store'
import type { ArtFrame, ArtLayoutOptions, ArtRecipe } from '../model'
import { ArtPresetDialog } from './ArtPresetDialog'
import { MaterialButton } from './MaterialButton'
import { ColorControl } from './ColorControl'
import { Button } from './primitives'
import './ArtCollagePanel.css'

const layouts = [
  ['stack', '散落堆叠'],
  ['focus', '重心构图'],
] as const

const fields = [
  { key: 'tilt', label: '最大倾角', max: 45, unit: '°' },
  { key: 'overlap', label: '重叠程度', max: 100, unit: '%' },
  { key: 'variation', label: '大小差异', max: 100, unit: '%' },
  { key: 'spread', label: '散落范围', max: 100, unit: '%' },
] as const

const recipeKeys = Object.keys(artRecipes[0].recipe) as (keyof ArtRecipe)[]

function makeDraft({ tilt, spread, overlap, variation, ...style }: ArtRecipe) {
  return {
    ...style,
    tilt: String(tilt),
    spread: String(spread),
    overlap: String(overlap),
    variation: String(variation),
  }
}

function LayoutIcon({ mode }: Pick<ArtLayoutOptions, 'mode'>) {
  return (
    <svg aria-hidden width="22" height="18" viewBox="0 0 26 21" fill="currentColor">
      {mode === 'stack' ? (
        <>
          <rect
            x="2"
            y="5"
            width="13"
            height="11"
            rx="1"
            transform="rotate(-16 8 10)"
            opacity=".55"
          />
          <rect
            x="11"
            y="3"
            width="13"
            height="11"
            rx="1"
            transform="rotate(14 17 8)"
            opacity=".75"
          />
          <rect x="7" y="8" width="13" height="11" rx="1" stroke="var(--panel)" />
        </>
      ) : (
        <>
          <rect x="1" y="1" width="9" height="7" rx="1" opacity=".65" />
          <rect x="16" y="13" width="9" height="7" rx="1" opacity=".65" />
          <rect x="5" y="4" width="16" height="13" rx="1" stroke="var(--panel)" />
        </>
      )}
    </svg>
  )
}

export function ArtCollagePanel() {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => makeDraft(artRecipes[0].recipe))
  const lastSeed = useRef<number | null>(null)
  const errorId = useId()
  const invalid = fields.filter(({ key, max }) => {
    const value = draft[key]
    const n = Number(value)
    return value === '' || !Number.isInteger(n) || n < 0 || n > max
  })
  const geometry = {
    mode: draft.mode,
    tilt: Number(draft.tilt),
    spread: Number(draft.spread),
    overlap: Number(draft.overlap),
    variation: Number(draft.variation),
  }
  const recipe: ArtRecipe | null = invalid.length ? null : { ...draft, ...geometry }

  function loadRecipe(recipe: ArtRecipe) {
    setDraft(makeDraft(recipe))
  }

  function nextSeed() {
    const [random] = crypto.getRandomValues(new Uint32Array(1))
    const seed = random === lastSeed.current ? (random + 1) >>> 0 : random
    lastSeed.current = seed
    return seed
  }

  return (
    <div
      className="ps-collage ps-art-collage"
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.stopPropagation()
        const input = event.target instanceof HTMLInputElement ? event.target : null
        if (input?.type === 'number' || (event.repeat && input?.type !== 'text'))
          event.preventDefault()
      }}
    >
      <Button size="small" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Images />
        艺术拼贴{open ? <ChevronUp /> : <ChevronDown />}
      </Button>
      <form hidden={!open} noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="ps-art-heading">
          <span>点击风格填入参数</span>
          <ArtPresetDialog recipe={recipe} load={loadRecipe} />
        </div>
        <div className="ps-tabs ps-art-recipes" role="group" aria-label="内置风格">
          {artRecipes.map(({ name, recipe: preset }) => (
            <Button
              key={name}
              size="small"
              aria-pressed={
                recipe !== null && recipeKeys.every((key) => recipe[key] === preset[key])
              }
              onClick={() => loadRecipe(preset)}
            >
              <i aria-hidden style={{ backgroundColor: preset.color }} />
              {name}
            </Button>
          ))}
        </div>
        <MaterialButton frame={draft.frame} />
        <div className="ps-art-options">
          <span>相框</span>
          <label className="ps-field ps-text-select">
            <select
              aria-label="相框"
              value={draft.frame}
              onChange={(event) =>
                setDraft({ ...draft, frame: event.currentTarget.value as ArtFrame })
              }
            >
              {artRecipes.map(({ name, recipe }) => (
                <option key={recipe.frame} value={recipe.frame}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="ps-text-toggle">
            <input
              type="checkbox"
              checked={draft.tape}
              onChange={(event) => setDraft({ ...draft, tape: event.currentTarget.checked })}
            />
            纸胶带
          </label>
          <span>底色</span>
          <ColorControl
            label="底色"
            value={draft.color}
            commit={(color) => setDraft({ ...draft, color })}
          />
          <label className="ps-text-toggle">
            <input
              type="checkbox"
              checked={draft.shadow}
              onChange={(event) => setDraft({ ...draft, shadow: event.currentTarget.checked })}
            />
            阴影
          </label>
        </div>
        <div className="ps-tabs" role="group" aria-label="艺术拼贴布局">
          {layouts.map(([key, label]) => (
            <Button
              key={key}
              size="small"
              aria-pressed={draft.mode === key}
              onClick={() => setDraft({ ...draft, mode: key })}
            >
              <LayoutIcon mode={key} />
              {label}
            </Button>
          ))}
        </div>
        <div className="ps-art-geometry">
          {fields.map((field) => (
            <label className="ps-field" key={field.key}>
              <span>{field.label}</span>
              <input
                type="number"
                required
                min={0}
                max={field.max}
                step={1}
                aria-label={field.label}
                aria-invalid={invalid.includes(field)}
                aria-describedby={invalid.includes(field) ? errorId : undefined}
                value={draft[field.key]}
                onChange={(event) => setDraft({ ...draft, [field.key]: event.currentTarget.value })}
              />
              <small>{field.unit}</small>
            </label>
          ))}
        </div>
        {invalid.length > 0 && (
          <div className="ps-error" role="alert" id={errorId}>
            {invalid.map(({ label, max }) => `${label}需为 0–${max} 的整数。`).join('')}
          </div>
        )}
        <small>重新排列保留原装饰。应用风格会重排并替换装饰。两者都保留调色。</small>
        <div className="ps-fields">
          <Button
            size="default"
            variant="outline"
            disabled={!recipe}
            onClick={() => {
              if (recipe) useEditor.getState().rearrangeArt({ ...geometry, seed: nextSeed() })
            }}
          >
            <Shuffle />
            重新排列
          </Button>
          <Button
            size="default"
            variant="default"
            disabled={!recipe}
            onClick={() => {
              if (recipe) useEditor.getState().applyArtStyle(recipe, nextSeed())
            }}
          >
            <Paintbrush />
            应用风格
          </Button>
        </div>
      </form>
    </div>
  )
}
