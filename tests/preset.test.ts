import { expect, it } from 'vitest'
import type { Layer, PresetSlot } from '../src/model'
import {
  createPresetDraft,
  detachPresetImage,
  editPresetWindow,
  presetBounds,
  presetSourceToProject,
  projectPresetFrame,
  projectToPresetSource,
  transformPreset,
  transformPresetImage,
} from '../src/core/preset'

const picture: Layer = {
  id: 'p1',
  name: '照片',
  assetId: 'a'.repeat(64),
  x: -30,
  y: 50,
  width: 160,
  height: 80,
  visible: true,
  rotation: 0,
  opacity: 0.8,
}
const other = { ...picture, id: 'p2', rotation: 90 }
const slots: PresetSlot[] = [
  { id: 'a', frame: { left: 0, top: 0, right: 100, bottom: 100 } },
  { id: 'b', frame: { left: 120, top: 0, right: 220, bottom: 100 } },
]
const draft = () => createPresetDraft([picture, other], slots)

it('places shared assets in stack order and covers each slot in the rotated picture axes', () => {
  const preview = draft()
  expect(preview.windows.map((w) => w.image)).toEqual([
    { ...picture, x: 50, y: 50, width: 200, height: 100 },
    { ...other, x: 170, y: 50, width: 200, height: 100 },
  ])
  expect(draft()).toEqual(preview)
  const vertical = [slots[0], { id: 'v', frame: { left: 0, top: 100, right: 100, bottom: 260 } }]
  const rotated = createPresetDraft([other, { ...picture, rotation: 35 }], vertical)
  expect(rotated.windows[1].image).toMatchObject({ id: 'p1', x: 50, y: 180 })
  for (const x of [0, 100]) {
    for (const y of [100, 260]) {
      const uv = projectToPresetSource(rotated, 'v', { x, y })
      for (const n of [uv.x, uv.y]) expect(Math.abs(n - 0.5)).toBeLessThanOrEqual(0.500000001)
    }
  }
  expect(picture).toMatchObject({ x: -30, y: 50, width: 160, height: 80 })
})

it('removes full turns only in the draft, including during separation', () => {
  const source = Object.freeze({ ...picture, rotation: -999999990 })
  const preview = createPresetDraft([source, other], slots)
  expect(preview.windows[0].image.rotation).toBe(-270)
  expect(detachPresetImage(preview, 'a').rotation).toBe(-270)
  expect(source.rotation).toBe(-999999990)
})

it('moves the picture only by actual travel, then crops without disturbing it or the background', () => {
  const initial = draft()
  const moved = editPresetWindow(initial, 'a', 'move', { x: 500, y: 0 })
  expect(moved.windows[0].image.x).toBe(70)
  expect(moved.windows[0].frame.right).toBe(120)
  expect(editPresetWindow(moved, 'a', 'move', { x: 5, y: 0 })).toBe(moved)
  const shrunk = editPresetWindow(moved, 'a', 'nw', { x: 30, y: 25 })
  expect(shrunk.windows[0].image).toBe(moved.windows[0].image)
  expect(shrunk.windows[1]).toBe(initial.windows[1])
  expect(presetBounds(shrunk)).toEqual({ left: 50, top: 0, right: 220, bottom: 100 })
  expect(shrunk.backgroundFrame).toBe(initial.backgroundFrame)
  expect(shrunk.backgroundFrame).toEqual(presetBounds(initial))
  expect(initial).toEqual(draft())
})

it('scales the parent about a project point while pan and zoom affect only one picture', () => {
  const initial = draft()
  const centre = { x: 50, y: 50 }
  const edited = transformPresetImage(initial, 'a', centre, 1.5, { x: 10, y: -5 })
  expect(edited.windows[0].image).toMatchObject({ x: 60, y: 45, width: 300, height: 150 })
  expect(edited.windows[0].frame).toBe(initial.windows[0].frame)
  expect(edited.windows[1]).toBe(initial.windows[1])
  const scaled = transformPreset(edited, centre, 2, { x: -5, y: 8 })
  expect(scaled.windows).toBe(edited.windows)
  expect(presetBounds(scaled)).toEqual({ left: -55, top: -42, right: 385, bottom: 158 })
  const [a, b] = scaled.windows.map((item) => projectPresetFrame(scaled, item.frame))
  expect(b.left - a.right).toBe(40)
  expect(projectPresetFrame(scaled, scaled.backgroundFrame)).toEqual(presetBounds(scaled))
  expect(detachPresetImage(scaled, 'a')).toMatchObject({ x: 65, y: 48, width: 600, height: 300 })
  expect(presetBounds(transformPreset(scaled, { x: 385, y: 158 }, 0.5))).toEqual({
    left: 165,
    top: 58,
    right: 385,
    bottom: 158,
  })
})

it('preserves source positions and reversible edits when removing all clipping', () => {
  for (const flipX of [false, true]) {
    for (const flipY of [false, true]) {
      const layer: Layer = {
        ...picture,
        flipX,
        flipY,
        rotation: -31,
        mask: 'ellipse',
        maskAngle: 73,
        crop: { x: 0.12, y: 0.34, width: 0.7, height: 0.25 },
        innerX: 0.2,
        innerY: -0.4,
        innerZoom: 1.33,
        adjustments: { exposure: 30, saturation: -10 },
        redactions: [
          {
            id: 'solid',
            kind: 'rect',
            rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
            effect: 'solid',
            strength: 16,
            color: '#111111',
            brushSize: 40,
          },
        ],
      }
      const initial = createPresetDraft([layer, other], slots)
      const state = transformPreset(initial, { x: 31, y: 72 }, 2.3)
      const image = state.windows[0].image
      const free = detachPresetImage(state, 'a')
      expect(free.crop).toBeUndefined()
      expect(free.mask).toBeUndefined()
      expect(free.innerZoom).toBeUndefined()
      expect(free.redactions).toBe(layer.redactions)
      expect(free.adjustments).toBe(layer.adjustments)
      expect(free).toMatchObject({
        flipX,
        flipY,
        opacity: 0.8,
        rotation: -31,
        assetId: picture.assetId,
      })
      // Independent reference: follow drawImageLayer's signed scale, pan, rotation and parent.
      const radians = (-31 * Math.PI) / 180
      for (const uv of [
        { x: 0, y: 1 },
        { x: 0.1, y: 0.2 },
        { x: 1, y: 0 },
      ]) {
        const dx = image.width * (0.2 + (flipX ? -1 : 1) * 1.33 * ((uv.x - 0.12) / 0.7 - 0.5))
        const dy = image.height * (-0.4 + (flipY ? -1 : 1) * 1.33 * ((uv.y - 0.34) / 0.25 - 0.5))
        const p = presetSourceToProject(state, 'a', uv)
        expect(p.x).toBeCloseTo(
          state.x + 2.3 * (image.x + dx * Math.cos(radians) - dy * Math.sin(radians)),
          6,
        )
        expect(p.y).toBeCloseTo(
          state.y + 2.3 * (image.y + dx * Math.sin(radians) + dy * Math.cos(radians)),
          6,
        )
        const back = projectToPresetSource(state, 'a', p)
        expect(back.x).toBeCloseTo(uv.x, 9)
        expect(back.y).toBeCloseTo(uv.y, 9)
      }
    }
  }
})

it('rejects invalid input atomically and ignores inactive mask parameters', () => {
  for (const changes of [
    { locked: true },
    { visible: false },
    { groupId: 'g' },
    { id: 'p2' },
    { assetId: undefined },
    { width: 0 },
    { height: NaN },
    { rotation: Infinity },
    { mask: 'rect' as const, innerZoom: 0 },
    { crop: { x: 0, y: 0, width: 0, height: 1 } },
  ])
    expect(() => createPresetDraft([{ ...picture, ...changes }, other], slots)).toThrow()
  expect(() => createPresetDraft([picture], slots)).toThrow()
  const initial = draft()
  const inactive = createPresetDraft([{ ...picture, innerZoom: 2, innerY: 1 }, other], slots)
  expect(detachPresetImage(inactive, 'a')).toEqual(detachPresetImage(initial, 'a'))
  const p = { x: 0, y: 0 }
  expect(() => detachPresetImage(initial, 'missing')).toThrow()
  expect(() => transformPreset(initial, p, 1, { x: Infinity, y: 0 })).toThrow()
  for (const n of [0, -1, NaN, 1e9, Infinity]) {
    expect(() => transformPreset(initial, p, n)).toThrow()
    expect(() => transformPresetImage(initial, 'a', p, n)).toThrow()
  }
  expect(initial).toEqual(draft())
})

it('rejects a scale if project coordinates would lose source precision', () => {
  const initial = draft()
  const centre = { x: 50, y: 50 }
  for (const scale of [1e-12, 1e-18, Number.MIN_VALUE]) {
    expect(() => transformPresetImage(initial, 'a', centre, scale)).toThrow()
    expect(() => transformPreset(initial, centre, scale)).toThrow()
  }
  const tiny = transformPresetImage(initial, 'a', centre, 1e-7)
  const uv = { x: 0.1, y: 0.2 }
  const back = projectToPresetSource(tiny, 'a', presetSourceToProject(tiny, 'a', uv))
  expect(back.x).toBeCloseTo(uv.x, 6)
  expect(back.y).toBeCloseTo(uv.y, 6)
  expect(() => transformPreset(tiny, centre, 1, { x: 1e8, y: 0 })).toThrow()
  expect(() => projectToPresetSource(tiny, 'a', { x: Number.MAX_VALUE, y: 3 })).toThrow()
  expect(() => presetSourceToProject(initial, 'a', { x: NaN, y: 0 })).toThrow()
})

it('scales pixel decorations on separation and preserves processing settings', () => {
  const decoration = {
    radius: 20,
    borderWidth: 10,
    padding: 10,
    shadow: true,
    shadowX: -20,
    shadowY: 30,
    shadowBlur: 10,
    shadowOpacity: 50,
  }
  const image = { ...picture, width: 80, decoration, adjustments: { exposure: 100 } }
  const preview = createPresetDraft([image, other], slots)
  const scaled = transformPreset(preview, { x: 0, y: 0 }, 0.1)
  const detached = detachPresetImage(scaled, 'a')
  expect(detached.decoration).toMatchObject({
    radius: 2,
    borderWidth: 1,
    padding: 1,
    shadow: true,
    shadowX: -2,
    shadowY: 3,
    shadowBlur: 1,
    shadowOpacity: 50,
  })
  expect(detached.adjustments).toBe(image.adjustments)
  expect(detachPresetImage(preview, 'a').decoration).toBe(decoration)
  expect(() => transformPreset(preview, { x: 0, y: 0 }, 10)).toThrow()
})

it('keeps a visible opening when removal of an inner zoom shrinks the decorated frame', () => {
  const image = { ...picture, width: 80, mask: 'rect' as const, decoration: { borderWidth: 10 } }
  for (const scale of [1, 0.5, 0.1]) {
    const preview = createPresetDraft([{ ...image, innerZoom: 0.1 }, other], slots)
    const small = transformPreset(preview, { x: 0, y: 0 }, scale)
    const free = detachPresetImage(small, 'a')
    expect(free.width).toBe(10 * scale)
    expect(free.decoration?.borderWidth).toBe(Math.round(scale))
    expect(free.width).toBeGreaterThan(2 * free.decoration!.borderWidth!)
  }
  const border = { borderWidth: 49 }
  const thick = createPresetDraft([{ ...image, decoration: border, innerZoom: 0.02 }, other], slots)
  expect(detachPresetImage(thick, 'a').decoration?.borderWidth).toBe(0)
})

it.each([
  [0.14, 1, 0, 6],
  [1, 0.14, 0, 6],
  [0.1, 1, 0.1, 4],
])(
  'leaves room for photo pixels at zoom %f, scale %f, padding %f',
  (innerZoom, scale, padding, border) => {
    const image: Layer = {
      ...picture,
      width: 80,
      mask: 'rect',
      innerZoom,
      decoration: { borderWidth: 49, padding },
    }
    const preview = createPresetDraft([image, other], slots)
    const small = transformPreset(preview, { x: 0, y: 0 }, scale)
    expect(detachPresetImage(small, 'a').decoration?.borderWidth).toBe(border)
  },
)
