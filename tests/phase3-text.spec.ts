import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

type RGB = readonly [number, number, number]
type Box = { left: number; top: number; right: number; bottom: number; count: number }
type Band = Box & { centerX: number; centerY: number }
type Shot = { width: number; height: number; data: Buffer; digest: string }

function makeShot(png: { width: number; height: number; data: Buffer }): Shot {
  return {
    width: png.width,
    height: png.height,
    data: png.data,
    digest: createHash('sha256').update(png.data).digest('hex'),
  }
}

function pixel(shot: Shot, x: number, y: number): number[] {
  const i = (y * shot.width + x) * 4
  return [...shot.data.subarray(i, i + 4)]
}

function alphaBox(shot: Shot): Box {
  let left = shot.width
  let top = shot.height
  let right = -1
  let bottom = -1
  let count = 0
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      if (shot.data[(y * shot.width + x) * 4 + 3] === 0) continue
      count += 1
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  return { left, top, right, bottom, count }
}

function bands(shot: Shot): Band[] {
  const result: Band[] = []
  let current: Box | null = null
  const push = () => {
    if (!current) return
    result.push({
      ...current,
      centerX: (current.left + current.right) / 2,
      centerY: (current.top + current.bottom) / 2,
    })
    current = null
  }
  for (let y = 0; y < shot.height; y++) {
    let rowLeft = shot.width
    let rowRight = -1
    let rowCount = 0
    for (let x = 0; x < shot.width; x++) {
      if (shot.data[(y * shot.width + x) * 4 + 3] === 0) continue
      rowCount += 1
      if (x < rowLeft) rowLeft = x
      if (x > rowRight) rowRight = x
    }
    if (rowCount === 0) {
      push()
      continue
    }
    if (!current) current = { top: y, bottom: y, left: rowLeft, right: rowRight, count: 0 }
    current.bottom = y
    if (rowLeft < current.left) current.left = rowLeft
    if (rowRight > current.right) current.right = rowRight
    current.count += rowCount
  }
  push()
  return result
}

function exactCount(shot: Shot, color: RGB, minAlpha = 250): number {
  let count = 0
  for (let i = 0; i < shot.data.length; i += 4) {
    if (shot.data[i + 3] < minAlpha) continue
    if (shot.data[i] === color[0] && shot.data[i + 1] === color[1] && shot.data[i + 2] === color[2])
      count += 1
  }
  return count
}

function nearColor(shot: Shot, color: RGB, tolerance = 8, minAlpha = 250) {
  let count = 0
  let sumX = 0
  let sumY = 0
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      const i = (y * shot.width + x) * 4
      if (shot.data[i + 3] < minAlpha) continue
      const diff = Math.max(
        Math.abs(shot.data[i] - color[0]),
        Math.abs(shot.data[i + 1] - color[1]),
        Math.abs(shot.data[i + 2] - color[2]),
      )
      if (diff <= tolerance) {
        count += 1
        sumX += x
        sumY += y
      }
    }
  }
  return {
    count,
    centerX: count ? sumX / count : Number.NaN,
    centerY: count ? sumY / count : Number.NaN,
  }
}

async function exportShot(page: Page): Promise<Shot> {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const download = await next
  const path = await download.path()
  if (!path) throw new Error('导出文件路径不可用')
  const shot = makeShot(PNG.sync.read(await readFile(path)))
  await expect(page.locator('.operation')).toHaveCount(0)
  return shot
}

async function gotoReady(page: Page): Promise<void> {
  await page.goto('/')
  await enterEditor(page)
  await expect(page.getByRole('button', { name: '添加文字 (T)' })).toBeVisible()
  await expect(page.locator('[data-layer]')).toHaveCount(0)
}

async function addTextByButton(page: Page): Promise<void> {
  await page.getByRole('button', { name: '添加文字 (T)' }).click()
  await page.locator('.upper-canvas').click()
  await expect(page.getByLabel('文字内容')).toBeFocused()
}

async function setNumber(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByLabel(label)
  await field.fill(value)
  await field.press('Enter')
  await expect(field).toHaveValue(value)
}

async function setColor(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByLabel(label)
  await field.fill(value)
  await expect(field).toHaveValue(value)
}

async function actualPixels(page: Page): Promise<void> {
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
}

async function canvasCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw new Error('画布不可见')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('T 点击画布新增并全选，多行中文一次撤销，字号独立撤销，再次编辑聚焦', async ({ page }) => {
  await gotoReady(page)
  await page.waitForTimeout(50)
  await page.keyboard.press('t')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await page.locator('.upper-canvas').click()
  const textarea = page.getByLabel('文字内容')
  await expect(textarea).toBeVisible()
  await expect(textarea).toBeFocused()
  await expect(textarea).toHaveValue('输入文字')
  const selection = await textarea.evaluate((element) => {
    const input = element as HTMLTextAreaElement
    return { start: input.selectionStart, end: input.selectionEnd, length: input.value.length }
  })
  expect(selection).toEqual({ start: 0, end: 4, length: 4 })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(1)
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')

  const original = await exportShot(page)
  expect(alphaBox(original).count).toBeGreaterThan(0)

  await textarea.click()
  await expect(textarea).toBeFocused()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('第一行')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('第二行')
  await expect(textarea).toHaveValue('第一行\n第二行')
  const multiline = await exportShot(page)
  expect(bands(multiline)).toHaveLength(2)
  const originalHeight = alphaBox(original).bottom - alphaBox(original).top
  const multilineHeight = alphaBox(multiline).bottom - alphaBox(multiline).top
  expect(multilineHeight).toBeGreaterThan(originalHeight + 30)

  await page.keyboard.press('Control+z')
  await expect(textarea).toHaveValue('输入文字')
  expect((await exportShot(page)).digest).toBe(original.digest)
  await page.keyboard.press('Control+y')
  await expect(textarea).toHaveValue('第一行\n第二行')
  expect((await exportShot(page)).digest).toBe(multiline.digest)

  await setNumber(page, '字号', '72')
  const larger = await exportShot(page)
  expect(alphaBox(larger).bottom - alphaBox(larger).top).toBeGreaterThan(multilineHeight + 20)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('字号')).toHaveValue('48')
  await expect(page.getByLabel('文字内容')).toHaveValue('第一行\n第二行')
  expect((await exportShot(page)).digest).toBe(multiline.digest)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('字号')).toHaveValue('72')
  expect((await exportShot(page)).digest).toBe(larger.digest)

  await page.getByLabel('文字内容').click()
  await expect(page.getByLabel('文字内容')).toBeFocused()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('第三行')
  await expect(page.getByLabel('文字内容')).toHaveValue('第三行')
  const editedAgain = await exportShot(page)
  expect(bands(editedAgain)).toHaveLength(1)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('文字内容')).toHaveValue('第一行\n第二行')
  expect((await exportShot(page)).digest).toBe(larger.digest)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('文字内容')).toHaveValue('第三行')
  expect((await exportShot(page)).digest).toBe(editedAgain.digest)
})

test('字体、颜色、粗斜体和下划线样式可测量，撤销重做恢复导出像素', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('Style WAVE 测试')
  await page.getByLabel('字体').selectOption('Arial')
  await setNumber(page, '字号', '96')
  const base = await exportShot(page)
  expect(exactCount(base, [255, 255, 255])).toBeGreaterThan(10000)
  expect(alphaBox(base).count).toBeGreaterThan(15000)

  await setColor(page, '文字颜色', '#1e90ff')
  const blue = await exportShot(page)
  expect(exactCount(blue, [30, 144, 255])).toBeGreaterThan(10000)
  expect(exactCount(blue, [30, 144, 255])).toBeGreaterThan(exactCount(blue, [255, 255, 255]) * 2)

  const boldButton = page.getByRole('button', { name: '加粗', exact: true })
  await boldButton.click()
  await expect(boldButton).toHaveAttribute('aria-pressed', 'true')
  const bold = await exportShot(page)
  expect(alphaBox(bold).count).toBeGreaterThan(alphaBox(blue).count + 5000)

  const italicButton = page.getByRole('button', { name: '斜体', exact: true })
  await italicButton.click()
  await expect(italicButton).toHaveAttribute('aria-pressed', 'true')
  const italic = await exportShot(page)
  expect(italic.digest).not.toBe(bold.digest)

  const underlineButton = page.getByRole('button', { name: '下划线', exact: true })
  await underlineButton.click()
  await expect(underlineButton).toHaveAttribute('aria-pressed', 'true')
  const underline = await exportShot(page)
  expect(alphaBox(underline).count).toBeGreaterThan(alphaBox(italic).count + 1000)

  await page.keyboard.press('Control+z')
  await expect(underlineButton).toHaveAttribute('aria-pressed', 'false')
  expect((await exportShot(page)).digest).toBe(italic.digest)
  await page.keyboard.press('Control+y')
  await expect(underlineButton).toHaveAttribute('aria-pressed', 'true')
  expect((await exportShot(page)).digest).toBe(underline.digest)

  await page.getByLabel('字体').selectOption('Georgia')
  await expect(page.getByLabel('字体')).toHaveValue('Georgia')
  const georgia = await exportShot(page)
  expect(georgia.digest).not.toBe(underline.digest)
  await page.getByLabel('字体').blur()
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('字体')).toHaveValue('Arial')
  expect((await exportShot(page)).digest).toBe(underline.digest)
})

test('行间距与三态对齐：行带中心移动、状态与撤销', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('WWWWWW\nI')
  await page.getByLabel('字体').selectOption('Arial')
  await setNumber(page, '字号', '100')
  await setNumber(page, '行间距', '1.3')
  const tight = await exportShot(page)
  const tightBands = bands(tight)
  expect(tightBands).toHaveLength(2)
  const tightHeight = alphaBox(tight).bottom - alphaBox(tight).top

  await setNumber(page, '行间距', '2.4')
  const loose = await exportShot(page)
  const looseBands = bands(loose)
  expect(looseBands).toHaveLength(2)
  expect(alphaBox(loose).count).toBe(alphaBox(tight).count)
  expect(alphaBox(loose).bottom - alphaBox(loose).top).toBeGreaterThan(tightHeight + 80)
  expect(looseBands[1].centerY - looseBands[0].centerY).toBeGreaterThan(
    tightBands[1].centerY - tightBands[0].centerY + 80,
  )
  expect(Math.abs(looseBands[0].centerX - 960)).toBeLessThan(15)
  expect(Math.abs(looseBands[1].centerX - 960)).toBeLessThan(15)

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('行间距')).toHaveValue('1.3')
  expect((await exportShot(page)).digest).toBe(tight.digest)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('行间距')).toHaveValue('2.4')
  expect((await exportShot(page)).digest).toBe(loose.digest)

  const left = page.getByRole('button', { name: '文本左对齐', exact: true })
  const center = page.getByRole('button', { name: '文本居中', exact: true })
  const right = page.getByRole('button', { name: '文本右对齐', exact: true })
  await expect(center).toHaveAttribute('aria-pressed', 'true')

  await left.click()
  await expect(left).toHaveAttribute('aria-pressed', 'true')
  await expect(center).toHaveAttribute('aria-pressed', 'false')
  const leftBands = bands(await exportShot(page))
  expect(leftBands).toHaveLength(2)
  expect(leftBands[1].centerX).toBeLessThan(960 - 100)
  expect(Math.abs(leftBands[0].centerX - 960)).toBeLessThan(15)

  await right.click()
  await expect(right).toHaveAttribute('aria-pressed', 'true')
  await expect(left).toHaveAttribute('aria-pressed', 'false')
  const rightBands = bands(await exportShot(page))
  expect(rightBands).toHaveLength(2)
  expect(rightBands[1].centerX).toBeGreaterThan(960 + 100)

  await center.click()
  await expect(center).toHaveAttribute('aria-pressed', 'true')
  expect((await exportShot(page)).digest).toBe(loose.digest)

  await left.click()
  await expect(left).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+z')
  await expect(center).toHaveAttribute('aria-pressed', 'true')
  await expect(left).toHaveAttribute('aria-pressed', 'false')
  expect((await exportShot(page)).digest).toBe(loose.digest)
})

test('背景、描边、阴影：状态与导出像素可测量，关闭后回到原样', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('Style WAVE 测试')
  await page.getByLabel('字体').selectOption('Arial')
  await setNumber(page, '字号', '96')
  const base = await exportShot(page)
  const baseBox = alphaBox(base)
  expect(exactCount(base, [255, 255, 255])).toBeGreaterThan(10000)

  const shadowToggle = page.getByLabel('文字阴影')
  await shadowToggle.check()
  await expect(shadowToggle).toBeChecked()
  await setColor(page, '阴影颜色', '#8b5cf6')
  await setNumber(page, '阴影模糊', '0')
  await setNumber(page, '阴影水平偏移', '40')
  await setNumber(page, '阴影垂直偏移', '40')
  const shadow = await exportShot(page)
  expect(exactCount(shadow, [139, 92, 246])).toBeGreaterThan(5000)
  expect(alphaBox(shadow).right).toBeGreaterThan(baseBox.right + 10)
  expect(alphaBox(shadow).bottom).toBeGreaterThan(baseBox.bottom + 10)

  await setNumber(page, '阴影模糊', '8')
  const blurred = await exportShot(page)
  expect(blurred.digest).not.toBe(shadow.digest)
  expect(alphaBox(blurred).count).toBeGreaterThan(alphaBox(shadow).count)

  await setNumber(page, '阴影模糊', '0')
  await shadowToggle.uncheck()
  await expect(shadowToggle).not.toBeChecked()
  expect((await exportShot(page)).digest).toBe(base.digest)

  const backgroundToggle = page.getByLabel('文字背景')
  await backgroundToggle.check()
  await setColor(page, '背景颜色', '#0f766e')
  const background = await exportShot(page)
  const bgBox = alphaBox(background)
  expect(exactCount(background, [15, 118, 110])).toBeGreaterThan(50000)
  expect(bgBox.count).toBe((bgBox.right - bgBox.left + 1) * (bgBox.bottom - bgBox.top + 1))
  expect(bgBox.left).toBeLessThan(baseBox.left)
  expect(bgBox.top).toBeLessThan(baseBox.top)
  expect(pixel(background, bgBox.left + 12, bgBox.top + 4)).toEqual([15, 118, 110, 255])

  const strokeToggle = page.getByLabel('文字描边')
  await strokeToggle.check()
  await setColor(page, '描边颜色', '#00e676')
  await setNumber(page, '描边宽度', '10')
  const stroked = await exportShot(page)
  expect(exactCount(background, [0, 230, 118])).toBe(0)
  expect(exactCount(stroked, [0, 230, 118])).toBeGreaterThan(10000)
  const strokedBox = alphaBox(stroked)
  // 新布局把字形 ink 与描边半宽计入层框，背景随之铺满变大的实际框。
  expect(strokedBox.count).toBe(
    (strokedBox.right - strokedBox.left + 1) * (strokedBox.bottom - strokedBox.top + 1),
  )
  expect(strokedBox.count).toBeGreaterThan(bgBox.count)

  await shadowToggle.check()
  await setColor(page, '阴影颜色', '#8b5cf6')
  await setNumber(page, '阴影模糊', '0')
  await setNumber(page, '阴影水平偏移', '40')
  await setNumber(page, '阴影垂直偏移', '40')
  const composed = await exportShot(page)
  const composedBox = alphaBox(composed)
  expect(exactCount(composed, [139, 92, 246])).toBeGreaterThan(5000)
  expect(composedBox.right).toBeGreaterThan(strokedBox.right + 10)
  // 新 textPadding 让 layer 框底到 623，+40 的阴影从字形底部越出后只到 631（+8px）。
  // 旧断言 +10 依赖旧框；保留严格越界，并确认仍有实质的 5px 以上下沿延伸。
  expect(composedBox.bottom).toBeGreaterThan(strokedBox.bottom)
  expect(composedBox.bottom).toBeGreaterThanOrEqual(strokedBox.bottom + 5)
  expect(composedBox.count).toBeGreaterThan(strokedBox.count)

  await backgroundToggle.uncheck()
  await strokeToggle.uncheck()
  await shadowToggle.uncheck()
  await expect(backgroundToggle).not.toBeChecked()
  await expect(strokeToggle).not.toBeChecked()
  await expect(shadowToggle).not.toBeChecked()
  expect((await exportShot(page)).digest).toBe(base.digest)
})

test('字段与画布拖动移动文字，撤销重做恢复坐标与导出位置', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('移动测试')
  const initial = await exportShot(page)
  const initialBox = alphaBox(initial)
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')

  await setNumber(page, '位置 X', '800')
  const shifted = await exportShot(page)
  const shiftedBox = alphaBox(shifted)
  expect(shiftedBox.left).toBe(initialBox.left - 160)
  expect(shiftedBox.right).toBe(initialBox.right - 160)
  expect(shiftedBox.top).toBe(initialBox.top)
  expect(shiftedBox.bottom).toBe(initialBox.bottom)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  expect((await exportShot(page)).digest).toBe(initial.digest)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('位置 X')).toHaveValue('800')
  expect((await exportShot(page)).digest).toBe(shifted.digest)

  await actualPixels(page)
  const centre = await canvasCentre(page)
  await page.mouse.move(centre.x - 160, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x - 120, centre.y + 30, { steps: 12 })
  await page.mouse.up()
  await expect(page.getByLabel('位置 X')).toHaveValue('840')
  await expect(page.getByLabel('位置 Y')).toHaveValue('570')
  const dragged = await exportShot(page)
  const draggedBox = alphaBox(dragged)
  expect(draggedBox.left).toBe(initialBox.left - 120)
  expect(draggedBox.top).toBe(initialBox.top + 30)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('位置 X')).toHaveValue('800')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')
  expect((await exportShot(page)).digest).toBe(shifted.digest)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('位置 X')).toHaveValue('840')
  await expect(page.getByLabel('位置 Y')).toHaveValue('570')
  expect((await exportShot(page)).digest).toBe(dragged.digest)
})

test('文字层内部复制粘贴不依赖图片素材，偏移固定且撤销重做正确', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('复制文字 世界')
  await page.getByLabel('字体').selectOption('Arial')
  await setNumber(page, '字号', '72')
  await setColor(page, '文字颜色', '#1e90ff')
  const before = await exportShot(page)
  const beforeBox = alphaBox(before)
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  await expect(rows).toHaveCount(1)
  await expect(active).toHaveCount(1)

  // Clipboard APIs are never touched: only a synthetic DataTransfer and ClipboardEvent.
  const clipboard = await page.evaluateHandle(() => new DataTransfer())
  const send = (action: 'copy' | 'paste') =>
    clipboard.evaluate((data, type) => {
      const event = new ClipboardEvent(type, {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      })
      document.body.dispatchEvent(event)
      return event.defaultPrevented
    }, action)

  expect(await send('copy')).toBe(true)
  expect(await send('paste')).toBe(true)
  await expect(rows).toHaveCount(2)
  await expect(active).toHaveCount(1)
  await expect(page.getByLabel('位置 X')).toHaveValue('984')
  await expect(page.getByLabel('位置 Y')).toHaveValue('564')
  await expect(page.getByLabel('文字内容')).toHaveValue('复制文字 世界')
  await expect(page.getByLabel('字体')).toHaveValue('Arial')
  await expect(page.getByLabel('字号')).toHaveValue('72')
  await expect(page.getByLabel('文字颜色')).toHaveValue('#1e90ff')
  await expect(page.locator('[data-layer]').getByLabel('文字图层', { exact: true })).toHaveCount(2)
  await expect(page.locator('[data-layer] img')).toHaveCount(0)
  await expect(page.locator('.operation')).toHaveCount(0)
  const after = await exportShot(page)
  const afterBox = alphaBox(after)
  expect(afterBox.left).toBe(beforeBox.left)
  expect(afterBox.top).toBe(beforeBox.top)
  expect(afterBox.right).toBe(beforeBox.right + 24)
  expect(afterBox.bottom).toBe(beforeBox.bottom + 24)
  expect(afterBox.count).toBeGreaterThan(beforeBox.count)

  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(1)
  expect((await exportShot(page)).digest).toBe(before.digest)
  await page.keyboard.press('Control+y')
  await expect(rows).toHaveCount(2)
  expect((await exportShot(page)).digest).toBe(after.digest)
  await clipboard.dispose()
})

test('文字图层拖拽排序后覆盖顺序改变，锁/隐/删保护及撤销可用', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('文字层')
  await page.getByLabel('文字背景').check()
  await setColor(page, '背景颜色', '#d9480f')
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('文字层')
  await page.getByLabel('文字背景').check()
  await setColor(page, '背景颜色', '#1971c2')
  const original = await exportShot(page)
  const box = alphaBox(original)
  const sx = box.left + 12
  const sy = box.top + 4
  expect(pixel(original, sx, sy)).toEqual([25, 113, 194, 255])
  const blueCount = exactCount(original, [25, 113, 194])
  expect(blueCount).toBeGreaterThan(8000)
  expect(blueCount).toBeLessThan(box.count)

  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('文字 2')
  const grip = await rows.filter({ hasText: '文字 2' }).getByLabel('拖动排序').boundingBox()
  const target = await rows.filter({ hasText: '文字 1' }).boundingBox()
  if (!grip || !target) throw new Error('找不到排序手柄或目标图层')
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height - 4, { steps: 8 })
  await page.mouse.up()
  await expect(rows.first()).toContainText('文字 1')
  const reordered = await exportShot(page)
  expect(pixel(reordered, sx, sy)).toEqual([217, 72, 15, 255])

  await page.keyboard.press('Control+z')
  await expect(rows.first()).toContainText('文字 2')
  expect((await exportShot(page)).digest).toBe(original.digest)

  await page.getByText('文字 2', { exact: true }).click()
  await expect(active).toHaveCount(1)
  const row2 = rows.filter({ hasText: '文字 2' })
  await row2.getByLabel('锁定图层').click()
  await expect(row2.getByLabel('解锁图层')).toBeVisible()
  await expect(page.getByText('图层已锁定')).toBeVisible()
  await expect(page.getByLabel('文字内容')).toHaveCount(0)
  await expect(row2.getByLabel('拖动排序')).toBeDisabled()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+d')
  await page.keyboard.press('ArrowRight')
  await expect(rows).toHaveCount(2)
  expect((await exportShot(page)).digest).toBe(original.digest)

  await row2.getByLabel('解锁图层').click()
  await expect(page.getByLabel('文字内容')).toHaveValue('文字层')
  await row2.getByLabel('隐藏图层').click()
  await expect(row2).toHaveAttribute('data-hidden', 'true')
  const hidden = await exportShot(page)
  expect(pixel(hidden, sx, sy)).toEqual([217, 72, 15, 255])
  await row2.getByLabel('显示图层').click()
  await expect(row2).toHaveAttribute('data-hidden', 'false')
  expect((await exportShot(page)).digest).toBe(original.digest)

  await page.getByText('文字 2', { exact: true }).click()
  await expect(active).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(1)
  const deleted = await exportShot(page)
  expect(pixel(deleted, sx, sy)).toEqual([217, 72, 15, 255])
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
  expect((await exportShot(page)).digest).toBe(original.digest)
})

test('文字层禁用裁剪与打码、C/R 无效果；既有图片裁剪回归仍可用', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('不可裁剪')
  const original = await exportShot(page)
  const cropButton = page.getByRole('button', { name: '裁剪 (C)', exact: true })
  const redactButton = page.getByRole('button', { name: '打码 (R)', exact: true })
  await expect(cropButton).toBeDisabled()
  await expect(redactButton).toBeDisabled()

  await page.keyboard.press('c')
  await expect(page.getByRole('button', { name: '应用裁剪' })).toHaveCount(0)
  await expect(cropButton).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('r')
  await expect(page.getByRole('button', { name: '纯色遮挡', exact: true })).toHaveCount(0)
  await expect(redactButton).toHaveAttribute('aria-pressed', 'false')
  expect((await exportShot(page)).digest).toBe(original.digest)

  await page.keyboard.press('Delete')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  const png = new PNG({ width: 240, height: 120 })
  const left = [232, 88, 36, 255]
  const right = [32, 120, 220, 255]
  for (let y = 0; y < 120; y++) {
    for (let x = 0; x < 240; x++) {
      png.data.set(x < 120 ? left : right, (y * 240 + x) * 4)
    }
  }
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await chooser
  ).setFiles({
    name: 'crop-regression.png',
    mimeType: 'image/png',
    buffer: PNG.sync.write(png),
  })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await expect(cropButton).toBeEnabled()
  await cropButton.click()
  await page.getByRole('button', { name: '1:1', exact: true }).click()
  await page.getByRole('button', { name: '应用裁剪' }).click()
  await expect(page.getByLabel('图片宽度')).toHaveValue('120')
  await expect(page.getByLabel('图片高度')).toHaveValue('120')
  const cropped = await exportShot(page)
  expect(alphaBox(cropped)).toEqual({ left: 900, top: 480, right: 1019, bottom: 599, count: 14400 })
  expect(pixel(cropped, 930, 540)).toEqual(left)
  expect(pixel(cropped, 990, 540)).toEqual(right)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('图片宽度')).toHaveValue('240')
  await expect(page.getByLabel('图片高度')).toHaveValue('120')
  const restored = await exportShot(page)
  expect(alphaBox(restored)).toEqual({
    left: 840,
    top: 480,
    right: 1079,
    bottom: 599,
    count: 28800,
  })
  expect(pixel(restored, 900, 540)).toEqual(left)
  expect(pixel(restored, 1020, 540)).toEqual(right)
})

test('100% 预览与导出 PNG 像素一致，适应窗口不改变导出', async ({ page }) => {
  await gotoReady(page)
  const fitZoom = (await page.getByLabel('缩放比例').textContent())?.trim() ?? ''
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('Preview 同步')
  await setNumber(page, '字号', '72')
  await page.getByLabel('文字背景').check()
  await setColor(page, '背景颜色', '#0f766e')
  await page.getByLabel('文字描边').check()
  await setColor(page, '描边颜色', '#00e676')
  await setNumber(page, '描边宽度', '8')
  const noShadow = await exportShot(page)
  await page.getByLabel('文字阴影').check()
  await setColor(page, '阴影颜色', '#8b5cf6')
  await setNumber(page, '阴影模糊', '4')
  await setNumber(page, '阴影水平偏移', '18')
  await setNumber(page, '阴影垂直偏移', '18')
  const styled = await exportShot(page)
  expect(exactCount(styled, [15, 118, 110])).toBeGreaterThan(10000)
  expect(exactCount(styled, [0, 230, 118])).toBeGreaterThan(500)
  // Canvas 阴影柔边在 GPU 与软件栅格后端上的通道量化不同；按容差 8 统计阴影色，
  // 并以无阴影基线核对阴影确实存在且沿右下方向偏移，不用单一后端的纯色像素数作阈值。
  const shadowLike = nearColor(styled, [139, 92, 246], 8)
  expect(shadowLike.count).toBeGreaterThan(1000)
  expect(nearColor(noShadow, [139, 92, 246], 8).count).toBe(0)
  expect(shadowLike.centerX).toBeGreaterThan(styled.width / 2 + 10)
  expect(shadowLike.centerY).toBeGreaterThan(styled.height / 2 + 10)
  expect(alphaBox(styled).right).toBeGreaterThan(alphaBox(noShadow).right)

  await page.keyboard.press('Escape')
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(0)
  await expect(page.getByLabel('文字内容')).toHaveCount(0)
  await actualPixels(page)
  await page.waitForTimeout(100)
  const dataUrl = await page.locator('.lower-canvas').evaluate((element) => {
    return (element as HTMLCanvasElement).toDataURL('image/png')
  })
  const preview = makeShot(
    PNG.sync.read(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')),
  )
  expect(preview.width).toBe(1016)
  expect(preview.height).toBe(752)
  const exported = await exportShot(page)
  expect(exported.width).toBe(1920)
  expect(exported.height).toBe(1080)
  const dx = (exported.width - preview.width) / 2
  const dy = (exported.height - preview.height) / 2
  expect(Number.isInteger(dx)).toBe(true)
  expect(Number.isInteger(dy)).toBe(true)

  let opaque = 0
  let empty = 0
  let partial = 0
  let opaqueMismatch = 0
  let emptyMismatch = 0
  let partialMismatch = 0
  const checkers = [
    [255, 255, 255],
    [243, 244, 246],
  ] as const
  for (let y = 0; y < preview.height; y++) {
    for (let x = 0; x < preview.width; x++) {
      const pi = (y * preview.width + x) * 4
      const ei = ((y + dy) * exported.width + x + dx) * 4
      const alpha = exported.data[ei + 3]
      if (alpha === 255) {
        opaque += 1
        if (
          preview.data[pi] !== exported.data[ei] ||
          preview.data[pi + 1] !== exported.data[ei + 1] ||
          preview.data[pi + 2] !== exported.data[ei + 2] ||
          preview.data[pi + 3] !== 255
        )
          opaqueMismatch += 1
      } else if (alpha === 0) {
        empty += 1
        const r = preview.data[pi]
        const g = preview.data[pi + 1]
        const b = preview.data[pi + 2]
        const checker =
          (r === 255 && g === 255 && b === 255) || (r === 243 && g === 244 && b === 246)
        if (!checker || preview.data[pi + 3] !== 255) emptyMismatch += 1
      } else {
        partial += 1
        // 修复后阴影不再被图层框硬裁切，外溢柔边产生 0<alpha<255 的半透明像素。
        // 预览是棋盘底上的合成结果：必须等于 export RGBA 以 source-over 叠到正确棋盘色，
        // 8bit 量化允许每通道至多 2 的舍入差。
        let bestDifference = 255
        for (const checker of checkers) {
          const expected = [0, 1, 2].map((c) =>
            Math.round((exported.data[ei + c] * alpha + checker[c] * (255 - alpha)) / 255),
          )
          const difference = Math.max(
            ...expected.map((value, c) => Math.abs(preview.data[pi + c] - value)),
          )
          if (difference < bestDifference) bestDifference = difference
        }
        if (bestDifference > 2 || preview.data[pi + 3] !== 255) partialMismatch += 1
      }
    }
  }
  expect(partial).toBeGreaterThan(0)
  expect(partialMismatch).toBe(0)
  expect(opaqueMismatch).toBe(0)
  expect(emptyMismatch).toBe(0)
  expect(opaque).toBeGreaterThan(20000)
  expect(empty).toBeGreaterThan(500000)
  expect(opaque + empty + partial).toBe(preview.width * preview.height)

  await page.getByRole('button', { name: '适应窗口 (0)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText(fitZoom)
  const fitted = await exportShot(page)
  expect(fitted.width).toBe(exported.width)
  expect(fitted.height).toBe(exported.height)
  expect(fitted.digest).toBe(exported.digest)
})

test('未启用的背景、描边、阴影颜色控件禁用，点击不启用也不新增历史', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('禁用样式')
  const beforeAttempt = await exportShot(page)
  const beforeDigest = beforeAttempt.digest
  const controls = [
    ['文字背景', '背景颜色'],
    ['文字描边', '描边颜色'],
    ['文字阴影', '阴影颜色'],
  ] as const

  for (const [toggleLabel, colorLabel] of controls) {
    const toggle = page.getByLabel(toggleLabel)
    const colorField = page.getByLabel(colorLabel)
    await expect(toggle).not.toBeChecked()
    await expect(colorField).toBeDisabled()
    const beforeColor = await colorField.inputValue()

    // 真实按钮点击应因 disabled 被 Playwright 的可操作性检查拦住。
    let blocked = false
    try {
      await colorField.click({ timeout: 700 })
    } catch {
      blocked = true
    }
    expect(blocked).toBe(true)

    await expect(colorField).toBeDisabled()
    await expect(toggle).not.toBeChecked()
    await expect(colorField).toHaveValue(beforeColor)
    expect((await exportShot(page)).digest).toBe(beforeDigest)
  }

  // 若失败点击偷偷提交了一次样式，下面第一次 Undo 只会回到「禁用样式」而不是原文。
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('文字内容')).toHaveValue('输入文字')
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('文字内容')).toHaveValue('禁用样式')
  expect((await exportShot(page)).digest).toBe(beforeDigest)
})

test('组内双击文字可独立编辑并保持组合，撤销重做后仍可整组选择', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('组内文字一')
  await setNumber(page, '位置 X', '700')
  await setNumber(page, '位置 Y', '420')
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('组内文字二')
  await setNumber(page, '位置 X', '1220')
  await setNumber(page, '位置 Y', '650')

  const names = page.locator('[data-layer] button.ps-name')
  await names.filter({ hasText: '文字 1' }).click()
  await names.filter({ hasText: '文字 2' }).click({ modifiers: ['Control'] })
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
  await page.keyboard.press('Control+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(2)
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)

  await actualPixels(page)
  const centre = await canvasCentre(page)
  const beforeEdit = await exportShot(page)

  // 组整体处于选中（ActiveSelection）时双击组内第一段文字的中心。
  await page.mouse.dblclick(centre.x + (700 - 960), centre.y + (420 - 540))
  const content = page.getByLabel('文字内容')
  await expect(content).toBeFocused()
  await expect(content).toHaveValue('组内文字一')
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(1)
  await expect(page.getByLabel('组合成员')).toHaveCount(2)

  await content.fill('组内已改')
  await content.blur()
  const edited = await exportShot(page)
  expect(edited.digest).not.toBe(beforeEdit.digest)

  await page.keyboard.press('Control+z')
  await expect(content).toHaveValue('组内文字一')
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(1)
  await expect(page.getByLabel('组合成员')).toHaveCount(2)
  expect((await exportShot(page)).digest).toBe(beforeEdit.digest)

  await page.keyboard.press('Control+y')
  await expect(content).toHaveValue('组内已改')
  expect((await exportShot(page)).digest).toBe(edited.digest)

  // 编辑没有拆散组合：清空选择后点任意成员，仍应整组选中。
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(0)
  await names.filter({ hasText: '文字 2' }).click()
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
  await expect(page.getByLabel('组合成员')).toHaveCount(2)

  await page.keyboard.press('Control+Shift+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await names.filter({ hasText: '文字 2' }).click()
  await expect(page.getByLabel('文字内容')).toHaveValue('组内文字二')
  await names.filter({ hasText: '文字 1' }).click()
  await expect(page.getByLabel('文字内容')).toHaveValue('组内已改')
})

test('右下角拖拽等比缩放文字：字号与布局按主导轴同步，撤销重做恢复导出像素', async ({ page }) => {
  await gotoReady(page)
  await addTextByButton(page)
  await page.getByLabel('文字内容').fill('缩放比例测试')
  await setNumber(page, '字号', '96')
  await actualPixels(page)
  await expect.poll(async () => (await layerDims(page)).width).toBe(608)

  const before = await exportShot(page)
  const beforeBox = alphaBox(before)
  const beforeDims = await layerDims(page)
  expect(beforeDims).toEqual({ width: 608, height: 157 })
  expect(await page.getByLabel('字号').inputValue()).toBe('96')
  expect(await page.getByLabel('位置 X').inputValue()).toBe('960')
  expect(await page.getByLabel('位置 Y').inputValue()).toBe('540')

  const centre = await canvasCentre(page)
  await page.mouse.move(centre.x + beforeDims.width / 2, centre.y + beforeDims.height / 2)
  await page.waitForTimeout(150)
  await page.mouse.down()
  await page.mouse.move(
    centre.x + beforeDims.width / 2 + 120,
    centre.y + beforeDims.height / 2 + 20,
    { steps: 12 },
  )
  await page.mouse.up()
  await expect(page.getByLabel('字号')).not.toHaveValue('96')

  const fontAfterRaw = await page.getByLabel('字号').inputValue()
  const fontAfter = Number(fontAfterRaw)
  const afterDims = await layerDims(page)
  const factor = fontAfter / 96
  expect(factor).toBeGreaterThan(1.1)
  // 主导轴（水平）放大约 1.183 倍，字号和两轴布局尺寸必须同步等比，宽高比不变。
  expect(Math.abs(afterDims.width / beforeDims.width - factor)).toBeLessThan(0.01)
  expect(Math.abs(afterDims.height / beforeDims.height - factor)).toBeLessThan(0.01)
  expect(
    Math.abs(afterDims.width / afterDims.height - beforeDims.width / beforeDims.height),
  ).toBeLessThan(0.01)
  expect(await page.getByLabel('位置 X').inputValue()).not.toBe('960')

  const after = await exportShot(page)
  expect(after.digest).not.toBe(before.digest)
  const afterBox = alphaBox(after)
  expect(
    Math.abs(
      (afterBox.right - afterBox.left + 1) / (beforeBox.right - beforeBox.left + 1) - factor,
    ),
  ).toBeLessThan(0.02)
  expect(
    Math.abs(
      (afterBox.bottom - afterBox.top + 1) / (beforeBox.bottom - beforeBox.top + 1) - factor,
    ),
  ).toBeLessThan(0.02)
  expect(afterBox.count).toBeGreaterThan(beforeBox.count)

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('字号')).toHaveValue('96')
  expect(await layerDims(page)).toEqual(beforeDims)
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')
  expect((await exportShot(page)).digest).toBe(before.digest)

  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('字号')).toHaveValue(fontAfterRaw)
  expect(await layerDims(page)).toEqual(afterDims)
  expect((await exportShot(page)).digest).toBe(after.digest)
})

async function layerDims(page: Page): Promise<{ width: number; height: number }> {
  const text = await page.locator('footer').innerText()
  const match = text.match(/·\s*(\d+) × (\d+) px/)
  if (!match) throw new Error('未找到选中文字层的尺寸: ' + text)
  return { width: Number(match[1]), height: Number(match[2]) }
}
