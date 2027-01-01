import { expect, it, vi } from 'vitest'
import { imageAssetId } from './image-fixture'
import { defaultAnnotation, lineHeight } from '../src/annotation'
import {
  captureStyle,
  compatibleFields,
  styleChanges,
  type StyleField,
} from '../src/core/layerStyle'
import { draftProject, onEditError, useEditor } from '../src/core/store'
import { makeInk } from '../src/ink'
import type { Layer, Project } from '../src/model'
import { captureProject } from '../src/project'
import { MAX_MANIFEST_BYTES } from '../src/project/archive'
import { parseManifest } from '../src/project/manifest'
import { prepareManifest } from '../src/project/pack'
import { DEFAULT_TEXT, textLayout } from '../src/text'

// Exercise rollback at small test limits without allocating a ZIP32-sized document.
vi.mock('../src/project/limits', () => ({
  MAX_MANIFEST_BYTES: 4 * 1024 * 1024,
  MAX_LAYERS: 10_000,
}))

const get = useEditor.getState
const all: StyleField[] = [
  'radius',
  'stroke',
  'shadow',
  'opacity',
  'exposure',
  'saturation',
  'temperature',
]
const base = {
  name: '目标',
  x: 23,
  y: 51,
  width: 130,
  height: 57,
  rotation: 17,
  opacity: 1,
  visible: true,
}
const image = { ...base, id: 'photo', assetId: imageAssetId }
const text = { ...base, id: 'words', text: { ...DEFAULT_TEXT, content: '一行\n标题', bold: true } }
const arrow = { ...base, id: 'arrow', annotation: defaultAnnotation }
const marker = { ...base, id: 'number', marker: { number: 18, color: '#aaaaaa' } }
const border = { borderColor: '#123abc', borderWidth: 12 }
const shadow = {
  shadow: true,
  shadowColor: '#423568',
  shadowOpacity: 53,
  shadowBlur: 13,
  shadowX: -23,
  shadowY: 3,
}
const styled = {
  ...image,
  opacity: 0,
  decoration: { ...border, ...shadow, radius: 13, padding: 19 },
  adjustments: { exposure: 175, saturation: 46, temperature: -17, brightness: 32 },
}

function load(layers: Layer[]) {
  const project: Project = { version: 2, width: 640, height: 480, layers }
  get().loadProject(project)
  get().selectMany(layers.map((l) => l.id))
  return project
}

it('offers the matching family of fields and only opacity across layer types', () => {
  const layers = [image, text, arrow, marker]
  const fields = [all, ['stroke', 'shadow', 'opacity'], ['stroke', 'opacity'], ['opacity']]
  for (const [index, source] of layers.entries()) {
    const snapshot = captureStyle(source)
    for (const target of layers) {
      expect(compatibleFields(snapshot, target)).toEqual(
        source === target ? fields[index] : ['opacity'],
      )
      if (source !== target)
        expect(styleChanges(snapshot, [target], ['stroke', 'shadow'])).toEqual({})
    }
  }
})

it('captures detached style values and applies each image field independently', () => {
  const source = structuredClone(styled)
  const snapshot = captureStyle(source)
  source.decoration.shadowColor = '#888888'
  source.adjustments.exposure = -2
  source.opacity = 1
  const changes = {
    radius: { decoration: { radius: 13 } },
    stroke: { decoration: border },
    shadow: { decoration: shadow },
    opacity: { opacity: 0 },
    exposure: { adjustments: { exposure: 175 } },
    saturation: { adjustments: { saturation: 46 } },
    temperature: { adjustments: { temperature: -17 } },
  }
  for (const key of all)
    expect(styleChanges(snapshot, [image], [key])).toStrictEqual({ photo: changes[key] })
  expect(styleChanges(snapshot, [styled], all)).toStrictEqual({})
  expect(styleChanges(snapshot, [image], [])).toStrictEqual({})
})

it('merges sparse image settings, retains unrelated local values and clears default-only settings', () => {
  const target: Layer = {
    ...image,
    decoration: { padding: 4.2, gradientColor: '#AA3333', background: 'gradient', radius: 99 },
    adjustments: { brightness: -12.5, blur: 9, monochrome: true, contrast: 7, sharpness: 22 },
  }
  const next = styleChanges(captureStyle(styled), [target], ['stroke', 'temperature', 'shadow'])
  expect(next.photo).toStrictEqual({
    decoration: { ...target.decoration, ...border, ...shadow },
    adjustments: { ...target.adjustments, temperature: -17 },
  })
  expect(styleChanges(captureStyle(target), [target], all)).toStrictEqual({})
  const defaults = captureStyle(image)
  const decorated = {
    ...image,
    decoration: { ...border, ...shadow },
    adjustments: { exposure: 40 },
  }
  expect(styleChanges(defaults, [decorated], all)).toStrictEqual({
    photo: { decoration: undefined, adjustments: undefined },
  })
  const local = { ...image, decoration: { padding: 9 }, adjustments: { brightness: 5 } }
  expect(styleChanges(defaults, [local], all)).toStrictEqual({})
  expect(
    styleChanges(defaults, [{ ...local, decoration: { padding: 9, radius: 7 } }], all),
  ).toStrictEqual({ photo: { decoration: { padding: 9, radius: 0 } } })
})

it('rejects every target if a locked member is unchanged or incompatible', () => {
  const snapshot = captureStyle(styled)
  for (const blocked of [styled, marker]) {
    const changes = styleChanges(
      snapshot,
      [image, { ...blocked, id: 'other', locked: true }],
      ['radius'],
    )
    expect(changes).toStrictEqual({})
  }
})

it('commits one mixed batch for special IDs, preserving target geometry, children, and selection', () => {
  const photo: Layer = {
    ...image,
    id: '__proto__',
    groupId: 'group',
    crop: { x: 0.2, y: 0.1, width: 0.3, height: 0.5 },
    mask: 'heart',
    maskAngle: 32,
    innerZoom: 2,
    innerX: 0.1,
    innerY: -0.2,
    flipX: true,
    flipY: true,
    redactions: [
      {
        id: 'child',
        kind: 'rect',
        rect: { x: 0, y: 0, width: 0.25, height: 0.5 },
        color: '#123456',
        effect: 'solid',
        brushSize: 12,
        strength: 9,
        layerState: { locked: true },
      },
    ],
  }
  // Non-standard arrow hit height and non-square marker dimensions are legal in older files.
  const rest = [
    { ...text, id: 'constructor' },
    { ...arrow, id: 'toString', groupId: 'group' },
    { ...marker, id: 'hasOwnProperty' },
  ]
  const original = load([photo, ...rest])
  get().selectMany(['constructor', 'hasOwnProperty', '__proto__'])
  const selected = get().selectedIds
  const snapshot = captureStyle(styled)
  const changes = styleChanges(snapshot, original.layers, all)
  expect(Object.keys(changes)).toEqual(original.layers.map((layer) => layer.id))
  expect(get().patchMany(changes)).toBe(true)
  const edited = get().project
  expect(edited.layers[0]).toStrictEqual({
    ...photo,
    opacity: 0,
    decoration: { ...border, ...shadow, radius: 13 },
    adjustments: { exposure: 175, saturation: 46, temperature: -17 },
  })
  expect(edited.layers[0].redactions).toBe(photo.redactions)
  expect(edited.layers.slice(1)).toStrictEqual(rest.map((layer) => ({ ...layer, opacity: 0 })))
  expect(get().selectedIds).toEqual(selected)
  expect(get().patchMany(styleChanges(snapshot, edited.layers, all))).toBe(false)
  expect(get().project).toBe(edited)
  get().undo()
  expect(get().project).toBe(original)
  expect(get().selectedIds).toEqual(selected)
  expect(get().canUndo).toBe(false)
  expect(get().dirty).toBe(false)
  get().redo()
  expect(get().project).toBe(edited)
  expect(get().selectedIds).toEqual(selected)
})

it('applies text stroke and shadow independently, measuring the target only when the inset changes', () => {
  const stroke = { stroke: '#fe7700', strokeWidth: 11 }
  const shade = { shadow: '#aabbcc', shadowX: 19, shadowY: -6, shadowBlur: 40 }
  const donor = { ...DEFAULT_TEXT, content: '源', fontSize: 100, ...stroke, ...shade }
  const snapshot = captureStyle({ ...text, text: donor })
  donor.stroke = '#000000'
  expect(styleChanges(snapshot, [text], ['shadow'])).toStrictEqual({
    words: { text: { ...text.text, ...shade } },
  })
  const expected = { ...text.text, ...stroke }
  const { width, height } = textLayout(expected)
  expect(styleChanges(snapshot, [text], ['stroke'])).toStrictEqual({
    words: { text: expected, width, height },
  })
  const recolored = { ...text, text: { ...expected, stroke: '#000000' } }
  expect(styleChanges(snapshot, [recolored], ['stroke'])).toStrictEqual({
    words: { text: expected },
  })
  const changed = { ...text, text: { ...expected, ...shade } }
  expect(styleChanges(snapshot, [changed], all)).toStrictEqual({})
  const off = captureStyle(text)
  const measured = textLayout(text.text)
  expect(styleChanges(off, [changed], all)).toStrictEqual({
    words: { text: text.text, width: measured.width, height: measured.height },
  })
  const inactive = { ...text, text: { ...text.text, strokeWidth: 5 } }
  expect(styleChanges(off, [inactive], all)).toStrictEqual({ words: { text: text.text } })
})

it('changes only the requested member while editing a group', () => {
  const first = { ...image, groupId: 'g' }
  const second = { ...text, groupId: 'g' }
  const project = load([first, second])
  get().editGroupMember(first.id)
  const targets = project.layers.filter((layer) => get().selectedIds.includes(layer.id))
  expect(get().patchMany(styleChanges(captureStyle(styled), targets, ['opacity']))).toBe(true)
  expect(get().project.layers[0]).toStrictEqual({ ...first, opacity: 0 })
  expect(get().project.layers[1]).toBe(second)
  get().undo()
  expect(get().project).toBe(project)
  expect(get().selectedIds).toEqual([first.id])
})

it('preserves shape fills, ink centrelines and arrow length while the store derives hit boxes', () => {
  const stroke = { color: '#123abc', strokeWidth: 15 }
  const snapshot = captureStyle({
    ...arrow,
    annotation: { ...defaultAnnotation, ...stroke, kind: 'line' },
  })
  const ellipse: Layer = {
    ...arrow,
    id: 'shape',
    annotation: { ...defaultAnnotation, kind: 'ellipse', fill: '#654321' },
  }
  const ink = makeInk({ ...defaultAnnotation, kind: 'highlighter' }, [
    { x: 10, y: 20 },
    { x: 32, y: 20 },
  ])!
  const project = load([ellipse, ink, arrow])
  const changes = styleChanges(snapshot, project.layers, ['stroke'])
  for (const target of project.layers)
    expect(changes[target.id]).toStrictEqual({ annotation: { ...target.annotation, ...stroke } })
  expect(get().patchMany(changes)).toBe(true)
  const [shape, pen, line] = get().project.layers
  expect(shape).toStrictEqual({ ...ellipse, ...changes.shape })
  expect(pen).toStrictEqual({ ...ink, ...changes[ink.id], width: 22 + 15, height: 15 })
  expect(pen.ink).toBe(ink.ink)
  expect(line).toStrictEqual({
    ...arrow,
    ...changes.arrow,
    height: lineHeight(line.annotation!, arrow.width),
  })
  expect(styleChanges(snapshot, [shape, pen, line], ['stroke'])).toStrictEqual({})
})

it('avoids repeated writes when a legacy stroke is wider than the editable range', () => {
  const wide = { ...arrow, annotation: { ...defaultAnnotation, strokeWidth: 100 } }
  const snapshot = captureStyle(wide)
  expect(styleChanges(snapshot, [wide], all)).toStrictEqual({})
  const max = { ...arrow, annotation: { ...defaultAnnotation, strokeWidth: 64 } }
  expect(styleChanges(snapshot, [max], all)).toStrictEqual({})
})

it('keeps zero-span legacy pen axes fixed when pasting a thinner stroke in a batch', () => {
  const pen = { ...arrow, annotation: { ...defaultAnnotation, kind: 'pen', strokeWidth: 12 } }
  const layers = [
    {
      ...pen,
      id: 'v',
      width: 3,
      height: 120,
      ink: [
        { x: 0.5, y: 0 },
        { x: 0.5, y: 1 },
      ],
    },
    {
      ...pen,
      id: 'h',
      width: 120,
      height: 10,
      ink: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    },
    arrow,
  ]
  const { project } = parseManifest(
    new TextEncoder().encode(
      JSON.stringify({
        format: 'pixel-studio',
        formatVersion: 1,
        assets: [],
        project: { version: 1, width: 640, height: 480, layers },
      }),
    ),
  )
  get().loadProject(project)
  get().selectMany(['h', 'v', arrow.id])
  const snapshot = captureStyle({ ...arrow, annotation: { ...defaultAnnotation, strokeWidth: 4 } })
  expect(get().patchMany(styleChanges(snapshot, project.layers, ['stroke']))).toBe(true)
  const [vertical, horizontal, other] = get().project.layers
  expect(vertical).toMatchObject({ width: 4, height: 112, ink: project.layers[0].ink })
  expect(horizontal).toMatchObject({ width: 112, height: 4, ink: project.layers[1].ink })
  expect(other.annotation?.strokeWidth).toBe(4)
  get().undo()
  expect(get().project).toBe(project)
  expect(get().canUndo).toBe(false)
})

it('preserves target annotation extensions through style paste, save and reopen', () => {
  const annotation = { ...defaultAnnotation, custom: { id: 'local', value: 123 } }
  const project = load([{ ...arrow, annotation }])
  const snapshot = captureStyle({
    ...arrow,
    annotation: { ...defaultAnnotation, color: '#123456' },
  })
  expect(get().patchMany(styleChanges(snapshot, project.layers, ['stroke']))).toBe(true)
  const saved = parseManifest(prepareManifest(captureProject(get().project)))
  expect(saved.project.layers[0].annotation).toEqual({ ...annotation, color: '#123456' })
})

it('does not narrow a selection or request focus for a single-member legacy group', () => {
  load([{ ...text, groupId: 'single' }, arrow])
  const before = get()
  before.editGroupMember(text.id)
  expect(get()).toBe(before)
})

it('refuses the whole batch one target past the manifest limit and keeps selection and redo', () => {
  const pad = { ...text, id: 'pad', name: '' }
  const project: Project = { version: 2, width: 640, height: 480, layers: [image, text, pad] }
  const bytes = () => prepareManifest(captureProject(project)).byteLength
  // Changing opacity 1 to 0.2 costs two bytes per target. Only one would fit.
  pad.name = 'x'.repeat(MAX_MANIFEST_BYTES - 2 - bytes())
  expect(bytes()).toBe(MAX_MANIFEST_BYTES - 2)
  get().loadProject(project)
  get().selectMany([text.id, image.id])
  expect(get().patch(image.id, { rotation: 18 })).toBe(true)
  const saved = get().project
  get().markSaved(saved)
  get().undo()
  const before = get()
  const messages: string[] = []
  const stop = onEditError((message) => messages.push(message))
  try {
    const snapshot = captureStyle({ ...image, opacity: 0.2 })
    expect(before.patchMany(styleChanges(snapshot, [image, text], ['opacity']))).toBe(false)
    expect(messages).toEqual([expect.stringContaining('清单条目大小')])
    expect(get() === before).toBe(true)
    expect(draftProject() === project).toBe(true)
    get().redo()
    expect(get().project === saved).toBe(true)
    expect(get().dirty).toBe(false)
  } finally {
    stop()
    get().reset()
  }
})
