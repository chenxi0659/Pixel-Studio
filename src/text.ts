import type { Layer, TextData } from './model'
import { fontStack } from './fonts'
import { layerKind } from './core/references'

export const TEXT_PADDING = 8
/** Padding scales with type size so free-scaling keeps the same box proportions. */
export function textPadding(text: TextData) {
  return Math.max(TEXT_PADDING, text.fontSize / 6)
}
export const FONT_OPTIONS = [
  { value: 'Microsoft YaHei', label: '微软雅黑' },
  { value: 'SimSun', label: '宋体' },
  { value: 'KaiTi', label: '楷体' },
  { value: 'DengXian', label: '等线' },
  { value: 'Arial', label: 'Arial' },
  { value: 'Georgia', label: 'Georgia' },
] as const

export const DEFAULT_TEXT: TextData = {
  content: '输入文字',
  fontFamily: 'Microsoft YaHei',
  fontSize: 48,
  color: '#ffffff',
  bold: false,
  italic: false,
  underline: false,
  align: 'center',
  lineHeight: 1.3,
  background: null,
  stroke: null,
  strokeWidth: 2,
  shadow: null,
  shadowBlur: 4,
  shadowX: 2,
  shadowY: 2,
}

const HEX = /^#[0-9a-f]{6}$/i

export function isTextLayer(layer: Layer): layer is Layer & { text: TextData } {
  return layerKind(layer) === 'text'
}

function numberIn(value: number, min: number, max: number, fallback: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

function colorOrNull(value: string | null, fallback: string | null) {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback
}

/** Keep editor input safe while tolerating old or partial project data. */
export function normalizeText(text: TextData): TextData {
  const align = text.align === 'left' || text.align === 'right' ? text.align : 'center'
  return {
    content: typeof text.content === 'string' ? text.content : '',
    fontFamily:
      typeof text.fontFamily === 'string' && text.fontFamily.trim()
        ? text.fontFamily.trim()
        : DEFAULT_TEXT.fontFamily,
    fontSize: numberIn(text.fontSize, 6, 600, DEFAULT_TEXT.fontSize),
    color: colorOrNull(text.color, DEFAULT_TEXT.color) ?? DEFAULT_TEXT.color,
    ...(text.fontWeight &&
    text.fontWeight >= 100 &&
    text.fontWeight <= 900 &&
    text.fontWeight % 100 === 0 &&
    text.fontWeight >= 700 === Boolean(text.bold)
      ? { fontWeight: text.fontWeight }
      : {}),
    bold: Boolean(text.bold),
    italic: Boolean(text.italic),
    underline: Boolean(text.underline),
    align,
    lineHeight: numberIn(text.lineHeight, 0.6, 4, DEFAULT_TEXT.lineHeight),
    background: colorOrNull(text.background, null),
    stroke: colorOrNull(text.stroke, null),
    strokeWidth: numberIn(text.strokeWidth, 0, 40, DEFAULT_TEXT.strokeWidth),
    shadow: colorOrNull(text.shadow, null),
    shadowBlur: numberIn(text.shadowBlur, 0, 100, DEFAULT_TEXT.shadowBlur),
    shadowX: numberIn(text.shadowX, -100, 100, DEFAULT_TEXT.shadowX),
    shadowY: numberIn(text.shadowY, -100, 100, DEFAULT_TEXT.shadowY),
  }
}

export function textFontCss(text: TextData) {
  const weight = text.fontWeight ?? (text.bold ? 700 : 400)
  return `${text.italic ? 'italic ' : ''}${weight} ${text.fontSize}px ${fontStack(text.fontFamily)}`
}

let metrics: CanvasRenderingContext2D | null | undefined
function measureContext() {
  if (metrics !== undefined) return metrics
  if (typeof document === 'undefined') return (metrics = null)
  try {
    metrics = document.createElement('canvas').getContext('2d')
  } catch {
    metrics = null
  }
  return metrics
}

function fallbackWidth(line: string, text: TextData) {
  let units = 0
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0
    if (ch === '\t') units += 4 * 0.6
    else if (code >= 0x2e80) units += 1
    else if (ch === ' ') units += 0.33
    else if ("ilI.,:;!|'".includes(ch)) units += 0.28
    else if ('mwMW'.includes(ch)) units += 0.9
    else units += 0.6
  }
  return units * text.fontSize * (text.bold ? 1.03 : 1)
}

export interface TextLayout {
  lines: string[]
  width: number
  height: number
}

/** Extra space needed on each side for the stroke (without shadows, which may overflow). */
function strokeInset(text: TextData) {
  return text.stroke && text.strokeWidth > 0 ? text.strokeWidth / 2 : 0
}

/**
 * Layout is based on the glyph ink instead of the font's nominal em box: tight
 * line heights and italic overhangs must not be clipped. Shadows are allowed to
 * overflow the text layer, like a normal drop shadow.
 */
export function textLayout(text: TextData): TextLayout {
  const lines = text.content.split('\n')
  const ctx = measureContext()
  const lineStep = text.fontSize * text.lineHeight
  const block = lineStep * lines.length
  // Distances from the block centre to its top / bottom ink edge.
  let top = block / 2
  let bottom = block / 2
  let maxSide = 0
  if (ctx) {
    ctx.font = textFontCss(text)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const measured = ctx?.measureText(line)
    const advance = measured ? measured.width : fallbackWidth(line, text)
    const left = measured?.actualBoundingBoxLeft
    const right = measured?.actualBoundingBoxRight
    const inkSide = Math.max(
      advance / 2,
      Number.isFinite(left) ? Math.abs(left as number) : 0,
      Number.isFinite(right) ? Math.abs(right as number) : 0,
    )
    maxSide = Math.max(maxSide, inkSide)
    const ascent =
      measured && Number.isFinite(measured.actualBoundingBoxAscent)
        ? measured.actualBoundingBoxAscent
        : text.fontSize * 0.8
    const descent =
      measured && Number.isFinite(measured.actualBoundingBoxDescent)
        ? measured.actualBoundingBoxDescent
        : text.fontSize * 0.25
    const centre = (i + 0.5) * lineStep - block / 2
    top = Math.max(top, -centre + ascent)
    bottom = Math.max(bottom, centre + descent)
    if (text.underline)
      bottom = Math.max(bottom, centre + text.fontSize * 0.45 + Math.max(1, text.fontSize / 14) / 2)
  }
  const inset = textPadding(text) + strokeInset(text)
  return {
    lines,
    width: Math.max(32, Math.ceil((maxSide + inset) * 2)),
    height: Math.max(16, Math.ceil((Math.max(top, bottom) + inset) * 2)),
  }
}

export function createTextLayer(index: number, x: number, y: number): Layer & { text: TextData } {
  const text = { ...DEFAULT_TEXT }
  const { width, height } = textLayout(text)
  return {
    id: crypto.randomUUID(),
    text,
    name: `文字 ${index}`,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
  }
}

/** Canvas shadows ignore the current transform; scale their device-space values with the CTM. */
export function textShadowScale(ctx: CanvasRenderingContext2D) {
  const { a, b, c, d } = ctx.getTransform()
  const x = Math.hypot(a, c)
  const y = Math.hypot(b, d)
  return {
    x: Number.isFinite(x) && x > 0 ? x : 1,
    y: Number.isFinite(y) && y > 0 ? y : 1,
  }
}

/** Draw in layer-local space; the caller has already centred the origin and set opacity. */
export function drawTextBody(
  ctx: CanvasRenderingContext2D,
  text: TextData,
  width: number,
  height: number,
) {
  ctx.save()
  const shadowScale = textShadowScale(ctx)
  // No hard clip: shadows may overflow the layer while glyph ink stays inside
  // the layout box (which includes stroke and underline extents).
  if (text.background) {
    ctx.fillStyle = text.background
    ctx.fillRect(-width / 2, -height / 2, width, height)
  }
  ctx.font = textFontCss(text)
  ctx.textAlign = text.align
  ctx.textBaseline = 'middle'
  const lineStep = text.fontSize * text.lineHeight
  const inset = textPadding(text) + strokeInset(text)
  const anchor =
    text.align === 'left' ? -width / 2 + inset : text.align === 'right' ? width / 2 - inset : 0
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const lines = text.content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const y = (i + 0.5 - lines.length / 2) * lineStep
    if (text.shadow) {
      ctx.shadowColor = text.shadow
      ctx.shadowBlur = text.shadowBlur * Math.sqrt(shadowScale.x * shadowScale.y)
      ctx.shadowOffsetX = text.shadowX * shadowScale.x
      ctx.shadowOffsetY = text.shadowY * shadowScale.y
    } else {
      ctx.shadowColor = 'transparent'
      ctx.shadowBlur = 0
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = 0
    }
    if (text.stroke && text.strokeWidth > 0) {
      ctx.strokeStyle = text.stroke
      ctx.lineWidth = text.strokeWidth
      ctx.strokeText(line, anchor, y)
    }
    ctx.fillStyle = text.color
    ctx.fillText(line, anchor, y)
    if (text.underline) {
      const lineWidth = ctx.measureText(line).width
      const left =
        text.align === 'left'
          ? anchor
          : text.align === 'right'
            ? anchor - lineWidth
            : -lineWidth / 2
      ctx.strokeStyle = text.color
      ctx.lineWidth = Math.max(1, text.fontSize / 14)
      ctx.beginPath()
      ctx.moveTo(left, y + text.fontSize * 0.45)
      ctx.lineTo(left + lineWidth, y + text.fontSize * 0.45)
      ctx.stroke()
    }
  }
  ctx.restore()
}
