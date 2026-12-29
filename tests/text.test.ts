import { beforeEach, expect, it } from 'vitest'
import { useEditor } from '../src/core/store'
import { DEFAULT_TEXT, drawTextBody, normalizeText, textFontCss, textLayout, textShadowScale } from '../src/text'
import type { TextData } from '../src/model'

const state = useEditor.getState
const textOf = (): TextData => state().project.layers[0].text!

beforeEach(() => state().reset())

function placeText() {
  state().setTool('text')
  return state().addText({ x: 960, y: 540 })!
}

it('only accepts a finite placement in text mode and restores the previous selection', () => {
  const e = state()
  const previous = placeText()
  const saved = state().project
  e.markSaved(saved)
  const point = { x: -3.5, y: 87.25 }
  expect(e.addText(point)).toBeNull()
  e.setTool('text')
  e.setTool('text')
  expect(e.addText({ x: NaN, y: 2 })).toBeNull()
  expect(e.addText({ x: 3, y: Infinity })).toBeNull()
  expect(state()).toMatchObject({ dirty: false, tool: 'text', textFocus: null, selectedId: previous })
  expect(state().project).toBe(saved)
  const id = e.addText(point)
  expect(state().project.layers[1]).toMatchObject({ id, ...point })
  expect(state().tool).toBe('select')
  expect(e.addText(point)).toBeNull()
  e.undo()
  expect(state().project).toBe(saved)
  expect(state()).toMatchObject({ selectedIds: [previous], dirty: false, textFocus: null })
  e.redo()
  expect(state()).toMatchObject({ selectedIds: [id], dirty: true, textFocus: null })
})

it('adds a text layer centred on the project point with focus and one undo step', () => {
  const e = state()
  e.setTool('text')
  const id = e.addText({ x: 438.5, y: 220 })
  expect(id).toBeTruthy()
  const layer = state().project.layers[0]
  expect(layer).toMatchObject({ x: 438.5, y: 220 })
  expect(layer.id).toBe(id)
  expect(layer.name).toBe('文字 1')
  expect(layer.assetId).toBeUndefined()
  expect(layer.text).toEqual(DEFAULT_TEXT)
  expect(layer.width).toBe(textLayout(DEFAULT_TEXT).width)
  expect(layer.height).toBe(textLayout(DEFAULT_TEXT).height)
  expect(state().selectedIds).toEqual([id])
  expect(state().textFocus?.id).toBe(id)
  expect(state().canUndo).toBe(true)
  e.consumeTextFocus(state().textFocus!.seq)
  expect(state().textFocus).toBeNull()
  e.undo()
  expect(state().project.layers).toEqual([])
  e.redo()
  expect(state().project.layers[0].id).toBe(id)
})

it('coalesces a live text-edit session into one undo step', () => {
  const e = state()
  const id = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  const before = state().project
  e.beginTextEdit(id)
  e.beginTextEdit(id)
  e.updateTextDraft(id, { ...textOf(), content: '第一行' })
  e.updateTextDraft(id, { ...textOf(), content: '第一行\n第二行' })
  expect(textOf().content).toBe('第一行\n第二行')
  expect(textLayout(textOf()).lines).toEqual(['第一行', '第二行'])
  const typed = state().project
  e.endTextEdit()
  e.endTextEdit()
  expect(state().project).toBe(typed)
  e.undo()
  expect(state().project).toBe(before)
  e.redo()
  expect(state().project).toBe(typed)
  e.undo()
  e.undo()
  expect(state().project.layers).toEqual([])
})

it('makes style changes their own undo step after typed content', () => {
  const e = state()
  const id = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  const initial = state().project
  e.beginTextEdit(id)
  e.updateTextDraft(id, { ...textOf(), content: '标题' })
  const typed = state().project
  e.setText(id, { ...textOf(), color: '#FF0000', bold: true, fontSize: 72 })
  expect(textOf().color).toBe('#ff0000')
  expect(textOf().bold).toBe(true)
  expect(textOf().fontSize).toBe(72)
  expect(state().project.layers[0].width).toBe(textLayout(textOf()).width)
  e.undo()
  expect(state().project).toBe(typed)
  expect(state().project.layers[0].text?.bold).toBe(false)
  e.undo()
  expect(state().project).toBe(initial)
  e.undo()
  expect(state().project.layers).toEqual([])
  e.redo()
  expect(state().project.layers[0].text?.content).toBe('输入文字')
  e.redo()
  expect(state().project.layers[0].text?.content).toBe('标题')
  e.redo()
  expect(state().project.layers[0].text?.bold).toBe(true)
})

it('keeps locked, hidden and non-text-only commands off text layers', () => {
  const e = state()
  const id = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  e.patch(id, { locked: true })
  const locked = state().project
  e.beginTextEdit(id)
  e.updateTextDraft(id, { ...textOf(), content: '改不了' })
  e.setText(id, { ...textOf(), fontSize: 80 })
  e.requestTextEdit(id)
  expect(state().project).toBe(locked)
  expect(state().textFocus).toBeNull()
  e.patch(id, { locked: false })
  e.patch(id, { visible: false })
  e.requestTextEdit(id)
  expect(state().textFocus).toBeNull()
  e.patch(id, { visible: true })
  e.select(id)
  e.beginCrop()
  e.beginPrivacy()
  expect(state().cropDraft).toBeNull()
  expect(state().privacy).toBeNull()
})

it('edits only unlocked text and rejects no-op style writes', () => {
  const e = state()
  const id = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  const start = state().project
  e.setText(id, { ...textOf() })
  expect(state().project).toBe(start)
  e.beginTextEdit(id)
  e.endTextEdit()
  expect(state().canUndo).toBe(true)
  e.beginTextEdit(id)
  e.updateTextDraft(id, { ...textOf(), content: '新内容' })
  e.endTextEdit()
  expect(state().project.layers[0].text?.content).toBe('新内容')
  e.undo()
  expect(state().project).toBe(start)
})

it('duplicates text data independently and clamps display ranges', () => {
  const e = state()
  const id = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  e.duplicate(id)
  const [original, copy] = state().project.layers
  expect(copy.text).toEqual(original.text)
  expect(copy.text).not.toBe(original.text)
  expect(copy.name).toBe('文字 1 副本')
  expect(copy.x).toBe(original.x + 24)
  e.select(id)
  e.setText(id, { ...textOf(), fontSize: 600, strokeWidth: 40, lineHeight: 4 })
  expect(textOf().fontSize).toBe(600)
  const clamped = normalizeText({
    ...DEFAULT_TEXT,
    fontSize: 1,
    lineHeight: 99,
    strokeWidth: -3,
    shadowBlur: 999,
    shadowX: -999,
    color: 'red',
    background: '#ABCDEF',
  })
  expect(clamped.fontSize).toBe(6)
  expect(clamped.lineHeight).toBe(4)
  expect(clamped.strokeWidth).toBe(0)
  expect(clamped.shadowBlur).toBe(100)
  expect(clamped.shadowX).toBe(-100)
  expect(clamped.color).toBe(DEFAULT_TEXT.color)
  expect(clamped.background).toBe('#abcdef')
  expect(textFontCss({ ...clamped, italic: true, bold: true })).toContain('italic 700 6px')
  expect(textLayout({ ...DEFAULT_TEXT, content: '' }).width).toBe(32)
})

it('scales Canvas shadow blur and offsets with the active CTM', () => {
  const ctxAt = (scale: number) =>
    ({
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      getTransform: () => ({ a: scale, b: 0, c: 0, d: scale }),
      save() {},
      restore() {},
      fillRect() {},
      fillText() {},
      strokeText() {},
      measureText: () => ({ width: 20 }),
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
    }) as unknown as CanvasRenderingContext2D
  const text = { ...DEFAULT_TEXT, content: 'M', shadow: '#ff0000', shadowBlur: 8, shadowX: 40, shadowY: -20 }
  const identity = ctxAt(1)
  drawTextBody(identity, text, 100, 100)
  expect(identity.shadowBlur).toBe(8)
  expect(identity.shadowOffsetX).toBe(40)
  expect(identity.shadowOffsetY).toBe(-20)
  const zoomed = ctxAt(0.5)
  drawTextBody(zoomed, text, 100, 100)
  expect(zoomed.shadowBlur).toBe(4)
  expect(zoomed.shadowOffsetX).toBe(20)
  expect(zoomed.shadowOffsetY).toBe(-10)
  const rotated = textShadowScale({ getTransform: () => ({ a: 0, b: 2, c: -2, d: 0 }) } as unknown as CanvasRenderingContext2D)
  expect(rotated).toEqual({ x: 2, y: 2 })
  const anisotropic = textShadowScale({ getTransform: () => ({ a: 3, b: 0, c: 0, d: 2 }) } as unknown as CanvasRenderingContext2D)
  expect(anisotropic).toEqual({ x: 3, y: 2 })
  const degenerate = textShadowScale({ getTransform: () => ({ a: 0, b: 0, c: 0, d: 0 }) } as unknown as CanvasRenderingContext2D)
  expect(degenerate).toEqual({ x: 1, y: 1 })
})

it('applies group-level delete and duplicate to every member while inline-editing one', () => {
  const e = state()
  const a = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  const b = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  e.selectMany([a, b])
  e.group()
  const gid = state().project.layers[0].groupId
  expect(gid).toBeTruthy()
  e.requestTextEdit(a)
  expect(state().selectedIds).toEqual([a])
  expect(state().textFocus?.id).toBe(a)
  e.consumeTextFocus(state().textFocus!.seq)
  e.remove(state().selectedIds[0])
  expect(state().project.layers).toHaveLength(0)
  e.undo()
  expect(state().project.layers).toHaveLength(2)
  expect(state().project.layers.every((l) => l.groupId === gid)).toBe(true)
  e.duplicate(state().selectedIds[0])
  expect(state().project.layers).toHaveLength(4)
  const copies = state().project.layers.slice(2)
  expect(copies.map((l) => l.id)).toEqual(state().selectedIds)
  expect(copies.every((l) => l.groupId && l.groupId !== gid)).toBe(true)
  expect(copies[0].groupId).toBe(copies[1].groupId)
  e.undo()
  expect(state().project.layers).toHaveLength(2)
  e.redo()
  expect(state().project.layers).toHaveLength(4)
})

it('aligns and ungroups the whole group from a single-member inline-edit selection', () => {
  const e = state()
  const a = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  const b = placeText()
  e.consumeTextFocus(state().textFocus!.seq)
  e.selectMany([a, b])
  e.group()
  e.patch(a, { x: 100 })
  e.patch(b, { x: 500 })
  e.requestTextEdit(a)
  e.consumeTextFocus(state().textFocus!.seq)
  const before = state().project.layers.map((l) => l.x)
  e.align('left')
  const xs = state().project.layers.map((l) => l.x)
  // The group is one alignment unit; only the whole unit may move.
  expect(xs[1] - xs[0]).toBe(before[1] - before[0])
  expect(xs[0]).not.toBe(before[0])
  expect(xs[1]).not.toBe(before[1])
  expect(xs[0] - state().project.layers[0].width / 2).toBe(0)
  e.requestTextEdit(a)
  e.consumeTextFocus(state().textFocus!.seq)
  expect(state().selectedIds).toEqual([a])
  e.ungroup()
  expect(state().project.layers.map((l) => l.groupId)).toEqual([undefined, undefined])
})
