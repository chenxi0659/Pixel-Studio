import { neutral, sameAdjustments } from '../adjustments'
import { normalizeAnnotation } from '../annotation'
import { defaultDecoration, sameDecoration } from '../decoration'
import type { Adjustments, Change, Layer } from '../model'
import { textLayout } from '../text'
import { layerContent, layerKind } from './references'

const channels = ['exposure', 'saturation', 'temperature'] as const
const imageFields = ['radius', 'stroke', 'shadow', 'opacity', ...channels] as const
export type StyleField = (typeof imageFields)[number]
export type StyleSnapshot = ReturnType<typeof captureStyle>

/** Hold only the selected family of style values, never a layer or its payload. */
export function captureStyle(source: Layer) {
  const { opacity } = source
  const { kind, value } = layerContent(source)
  switch (kind) {
    case 'image': {
      const {
        radius,
        borderWidth,
        borderColor,
        shadow,
        shadowColor,
        shadowOpacity,
        shadowX,
        shadowY,
        shadowBlur,
      } = {
        ...defaultDecoration,
        ...source.decoration,
      }
      const { exposure, saturation, temperature } = { ...neutral, ...source.adjustments }
      return {
        kind,
        opacity,
        radius,
        stroke: { borderWidth, borderColor },
        shadow: { shadow, shadowColor, shadowOpacity, shadowX, shadowY, shadowBlur },
        exposure,
        saturation,
        temperature,
      } as const
    }
    case 'text': {
      const { stroke, strokeWidth, shadow, shadowX, shadowY, shadowBlur } = value
      return {
        kind,
        opacity,
        stroke: { stroke, strokeWidth },
        shadow: { shadow, shadowX, shadowY, shadowBlur },
      } as const
    }
    case 'annotation': {
      const { color, strokeWidth } = value
      return { kind, opacity, stroke: { color, strokeWidth } } as const
    }
    case 'preset':
    case 'marker':
      return { kind, opacity } as const
  }
}

export function compatibleFields(style: StyleSnapshot, target: Layer): StyleField[] {
  if (style.kind !== layerKind(target)) return ['opacity']
  if (style.kind === 'image') return [...imageFields]
  if (style.kind === 'text') return ['stroke', 'shadow', 'opacity']
  if (style.kind === 'annotation') return ['stroke', 'opacity']
  return ['opacity']
}

/** Keep sparse image settings sparse and avoid a new object for equal values. */
function merge<T extends object>(current: T, values: Partial<T>, defaults: T = current): T {
  let next = current
  for (const key in values) {
    const value = values[key]
    if (value === undefined || value === (current[key] ?? defaults[key])) continue
    if (next === current) next = { ...current }
    next[key] = value
  }
  return next
}

function styleChange(style: StyleSnapshot, target: Layer, fields: ReadonlySet<StyleField>): Change {
  const patch: Change = {}
  if (fields.has('opacity') && style.opacity !== target.opacity) patch.opacity = style.opacity
  if (style.kind !== layerKind(target)) return patch

  if (style.kind === 'image') {
    const decoration = target.decoration ?? {}
    const next = merge(
      decoration,
      {
        ...(fields.has('radius') && { radius: style.radius }),
        ...(fields.has('stroke') && style.stroke),
        ...(fields.has('shadow') && style.shadow),
      },
      defaultDecoration,
    )
    if (next !== decoration) patch.decoration = sameDecoration(next) ? undefined : next

    const adjustments = target.adjustments ?? {}
    const selected: Partial<Adjustments> = {}
    for (const key of channels) if (fields.has(key)) selected[key] = style[key]
    const adjusted = merge(adjustments, selected, neutral)
    if (adjusted !== adjustments)
      patch.adjustments = sameAdjustments(adjusted) ? undefined : adjusted
  }
  if (style.kind === 'text' && target.text) {
    const old = target.text
    const text = merge(old, {
      ...(fields.has('stroke') && style.stroke),
      ...(fields.has('shadow') && style.shadow),
    })
    if (text !== old) {
      patch.text = text
      if ((old.stroke ? old.strokeWidth : 0) !== (text.stroke ? text.strokeWidth : 0)) {
        const { width, height } = textLayout(text)
        patch.width = width
        patch.height = height
      }
    }
  }
  if (style.kind === 'annotation' && target.annotation && fields.has('stroke')) {
    const old = target.annotation
    const next = merge(old, style.stroke)
    if (next !== old) {
      // Legacy widths can exceed the editor's range. Compare the actual committed style too.
      const annotation = normalizeAnnotation(next)
      if (annotation.strokeWidth !== old.strokeWidth || annotation.color !== old.color)
        patch.annotation = annotation
    }
  }
  return patch
}

/** Pass the actual inspector targets, including any locked or incompatible members. */
export function styleChanges(
  style: StyleSnapshot,
  targets: readonly Layer[],
  fields: readonly StyleField[],
): Record<string, Change> {
  if (!fields.length || targets.some((target) => target.locked)) return {}
  const selected = new Set(fields)
  const updates: [string, Change][] = []
  for (const target of targets) {
    const patch = styleChange(style, target, selected)
    if (Object.keys(patch).length) updates.push([target.id, patch])
  }
  return Object.fromEntries(updates)
}
