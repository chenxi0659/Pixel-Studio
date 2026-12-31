import { validCrop } from '../core/crop'
import { fitPresetBackground, presetGeometry } from '../core/preset'
import { imageOwners, layerKind } from '../core/references'
import { MAX_COORDINATE } from '../core/size'
import type { Crop, Layer, PresetMask, Project, ProjectV2, ProjectV3 } from '../model'
import { MAX_MANIFEST_BYTES } from './archive'

export const MAX_LAYERS = 10_000
const MAX_REDACTIONS = 10_000
export const CURRENT_DOCUMENT_VERSION = 2 as const
export const LEGACY_DOCUMENT_VERSION = 1 as const
export const PRESET_DOCUMENT_VERSION = 3 as const

type Row = Record<string, unknown>
const row = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const str = (v: unknown, max = 1024): v is string => typeof v === 'string' && v.length <= max
const bool = (v: unknown) => typeof v === 'boolean'
const num = (v: unknown, min = -MAX_COORDINATE, max = MAX_COORDINATE): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const pos = (v: unknown) => num(v, Number.MIN_VALUE)
const one = (v: unknown, choices: string[]) => typeof v === 'string' && choices.includes(v)
const hex = (v: unknown) => str(v, 7) && /^#[0-9a-f]{6}$/i.test(v)
const paint = (v: unknown) => v === null || hex(v)
const id = (v: unknown): v is string => str(v, 128) && /^[a-zA-Z0-9_-]+$/.test(v)
export const assetId = (v: unknown): v is string => str(v, 64) && /^[0-9a-f]{64}$/.test(v)
const maybe = (v: unknown, pred: (v: unknown) => boolean) => v === undefined || pred(v)
const crop = (v: unknown) => row(v) && validCrop(v as unknown as Crop)

// Array.every skips holes. Structured cloning preserves them, but JSON writes null.
function everyItem(items: readonly unknown[], valid: (item: unknown) => boolean) {
  for (const item of items) if (!valid(item)) return false
  return true
}

function points(v: unknown) {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    everyItem(v, (p) => row(p) && num(p.x, -1e-8, 1 + 1e-8) && num(p.y, -1e-8, 1 + 1e-8))
  )
}

function text(v: unknown) {
  return (
    row(v) &&
    str(v.content, MAX_MANIFEST_BYTES) &&
    str(v.fontFamily, 256) &&
    maybe(v.fontWeight, (w) => num(w, 100, 900) && w % 100 === 0 && v.bold === w >= 700) &&
    num(v.fontSize, 6, 600) &&
    hex(v.color) &&
    [v.bold, v.italic, v.underline].every(bool) &&
    one(v.align, ['left', 'center', 'right']) &&
    num(v.lineHeight, 0.6, 4) &&
    [v.background, v.stroke, v.shadow].every(paint) &&
    num(v.strokeWidth, 0, 40) &&
    num(v.shadowBlur, 0, 100) &&
    num(v.shadowX, -100, 100) &&
    num(v.shadowY, -100, 100)
  )
}

function redactions(v: unknown) {
  if (!Array.isArray(v)) return false
  if (v.length > MAX_REDACTIONS)
    throw Error(
      `每个图片图层最多 ${MAX_REDACTIONS.toLocaleString('en-US')} 个打码区域，请先删除不需要的区域`,
    )
  const seen = new Set<string>()
  return everyItem(v, (r) => {
    if (!row(r) || !id(r.id) || seen.has(r.id)) return false
    seen.add(r.id)
    return (
      maybe(r.layerState, (state) =>
        partial(state, { hidden: (flag) => flag === true, locked: (flag) => flag === true }),
      ) &&
      one(r.effect, ['solid', 'pixelate', 'blur']) &&
      hex(r.color) &&
      num(r.strength, 2, 80) &&
      num(r.brushSize, 2, 300) &&
      (r.kind === 'rect' ? crop(r.rect) : r.kind === 'brush' && points(r.points))
    )
  })
}

function partial(v: unknown, fields: Record<string, (value: unknown) => boolean>) {
  return (
    row(v) &&
    Object.entries(v).every(([key, value]) => Object.hasOwn(fields, key) && fields[key](value))
  )
}

function image(v: Row, allowArt: boolean) {
  return (
    assetId(v.assetId) &&
    [v.flipX, v.flipY].every((x) => maybe(x, bool)) &&
    [v.maskAngle, v.innerX, v.innerY].every((x) => maybe(x, num)) &&
    maybe(v.innerZoom, pos) &&
    maybe(v.crop, crop) &&
    maybe(v.mask, (x) =>
      one(x, [
        'rect',
        'rounded',
        'circle',
        'ellipse',
        'heart',
        'triangle',
        'pentagon',
        'hexagon',
        'star',
        'diamond',
      ]),
    ) &&
    maybe(v.redactions, redactions) &&
    maybe(v.adjustments, (x) =>
      partial(x, {
        brightness: (n) => num(n, -100, 100),
        contrast: (n) => num(n, -100, 100),
        saturation: (n) => num(n, -100, 100),
        exposure: (n) => num(n, -200, 200),
        temperature: (n) => num(n, -100, 100),
        monochrome: bool,
        sharpness: (n) => num(n, 0, 100),
        blur: (n) => num(n, 0, 20),
      }),
    ) &&
    maybe(v.decoration, (x) =>
      partial(x, {
        artFrame: (n) => allowArt && one(n, ['instant', 'film', 'torn']),
        tape: (n) => allowArt && n === true,
        radius: (n) => num(n, 0, 512),
        borderWidth: (n) => num(n, 0, 120),
        borderColor: hex,
        padding: (n) => num(n, 0, 512),
        background: (n) => one(n, ['none', 'solid', 'gradient']),
        backgroundColor: hex,
        gradientColor: hex,
        gradientAngle: (n) => num(n, 0, 359),
        shadow: bool,
        shadowColor: hex,
        shadowOpacity: (n) => num(n, 0, 100),
        shadowX: (n) => num(n, -120, 120),
        shadowY: (n) => num(n, -120, 120),
        shadowBlur: (n) => num(n, 0, 60),
      }),
    )
  )
}

function only(v: Row, keys: string[]) {
  return Object.keys(v).every((key) => keys.includes(key))
}

function picture(v: unknown) {
  // Check the payload before descending: neither a nested owner nor a cycle can recurse.
  if (!row(v) || layerKind(v) !== 'image' || v.groupId !== undefined) return false
  // Match createPresetDraft: crop restoration and rendering must use the same reduced angle.
  return layer(v, PRESET_DOCUMENT_VERSION) && Math.abs(v.rotation) < 360
}

function background(v: unknown) {
  if (!row(v)) return false
  if (v.kind === 'transparent') return only(v, ['kind'])
  if (v.kind === 'solid') return only(v, ['kind', 'color']) && hex(v.color)
  return v.kind === 'image' && only(v, ['kind', 'image']) && picture(v.image)
}

function frame(v: unknown) {
  return row(v) && only(v, ['left', 'top', 'right', 'bottom'])
}

function preset(v: unknown): v is PresetMask {
  if (
    !row(v) ||
    !only(v, ['x', 'y', 'scale', 'backgroundFrame', 'background', 'windows']) ||
    !frame(v.backgroundFrame) ||
    !background(v.background) ||
    !Array.isArray(v.windows) ||
    v.windows.length > 100
  )
    return false
  return everyItem(
    v.windows,
    (w) =>
      row(w) && only(w, ['id', 'frame', 'image']) && id(w.id) && frame(w.frame) && picture(w.image),
  )
}

function layer(v: unknown, version: Project['version']): v is Layer {
  if (
    !row(v) ||
    !id(v.id) ||
    !str(v.name, MAX_MANIFEST_BYTES) ||
    !pos(v.width) ||
    !pos(v.height) ||
    ![v.x, v.y, v.rotation].every((x) => num(x)) ||
    !bool(v.visible) ||
    !num(v.opacity, 0, 1) ||
    !maybe(v.groupId, id) ||
    !maybe(v.locked, bool)
  )
    return false
  const kind = layerKind(v)
  if (!kind) return false
  if (kind === 'image') return v.ink === undefined && image(v, version !== LEGACY_DOCUMENT_VERSION)
  if (
    [
      'decoration',
      'adjustments',
      'redactions',
      'mask',
      'crop',
      'innerZoom',
      'innerX',
      'innerY',
      'maskAngle',
      'flipX',
      'flipY',
    ].some((key) => v[key] !== undefined)
  )
    return false
  if (kind === 'preset') {
    if (
      version !== PRESET_DOCUMENT_VERSION ||
      v.groupId !== undefined ||
      v.ink !== undefined ||
      !preset(v.preset)
    )
      return false
    const bounds = presetGeometry(v.preset)
    const { background } = v.preset
    if (background.kind === 'image') fitPresetBackground(v.preset, background.image)
    return (
      v.rotation === 0 &&
      v.x === bounds.x &&
      v.y === bounds.y &&
      v.width === bounds.width &&
      v.height === bounds.height
    )
  }
  if (kind === 'text') return v.ink === undefined && text(v.text)
  if (kind === 'marker') {
    const m = v.marker
    return (
      v.ink === undefined &&
      row(m) &&
      hex(m.color) &&
      num(m.number, 1, 9999) &&
      Number.isInteger(m.number)
    )
  }
  const a = v.annotation
  return (
    row(a) &&
    hex(a.color) &&
    paint(a.fill) &&
    num(a.strokeWidth, 0.01, 300) &&
    (one(a.kind, ['pen', 'highlighter'])
      ? points(v.ink)
      : v.ink === undefined && one(a.kind, ['arrow', 'line', 'rect', 'ellipse']))
  )
}

export function validateProject(value: unknown): Project {
  if (
    !row(value) ||
    (value.version !== LEGACY_DOCUMENT_VERSION &&
      value.version !== CURRENT_DOCUMENT_VERSION &&
      value.version !== PRESET_DOCUMENT_VERSION)
  )
    throw Error('不支持此项目文档版本')
  const { width, height, layers } = value
  if (
    !num(width, 1, 8192) ||
    !num(height, 1, 8192) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width * height > 33554432 ||
    !Array.isArray(layers) ||
    layers.length > MAX_LAYERS
  )
    throw Error('项目画板尺寸或图层数量超限')
  const ids = new Set<string>()
  function register(key: string) {
    if (ids.has(key)) throw Error('项目包含无效或重复图层')
    ids.add(key)
    if (ids.size > MAX_LAYERS) throw Error('项目图层数量超限（含预设图片和背景）')
  }
  for (const item of layers as unknown[]) {
    if (!layer(item, value.version)) throw Error('项目包含无效或重复图层')
    register(item.id)
    if (item.preset) for (const owner of imageOwners(item)) register(owner.id)
  }
  return { version: value.version, width, height, layers: layers as Layer[] }
}

/** Convert a fully validated legacy document without changing any layer payload. */
export function migrateProject(
  value: unknown,
  expectedVersion?: Project['version'],
): ProjectV2 | ProjectV3 {
  const project = validateProject(value)
  if (expectedVersion !== undefined && project.version !== expectedVersion)
    throw Error('项目文档版本与清单版本不匹配')
  if (project.version === PRESET_DOCUMENT_VERSION) return { ...project, version: project.version }
  const migrated: ProjectV2 = { ...project, version: CURRENT_DOCUMENT_VERSION }
  if (project.version === LEGACY_DOCUMENT_VERSION) validateProject(migrated)
  return migrated
}
