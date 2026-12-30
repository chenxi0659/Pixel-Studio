import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

type Fixture = { name: string; mimeType: string; buffer: Buffer }

function makeImage(
  name: string,
  width: number,
  height: number,
  colorAt: (x: number, y: number) => readonly number[],
): Fixture {
  const png = new PNG({ width, height })
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4
      const color = colorAt(x, y)
      png.data[p] = color[0]
      png.data[p + 1] = color[1]
      png.data[p + 2] = color[2]
      png.data[p + 3] = color[3] ?? 255
    }
  }
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(png) }
}

function solid(name: string, width: number, height: number, color: readonly number[]): Fixture {
  return makeImage(name, width, height, () => color)
}

type Shot = {
  width: number
  height: number
  pixel: (x: number, y: number) => number[]
  alphaBox: () => { left: number; top: number; right: number; bottom: number; count: number }
}

/** Reads the 1920x1080 PNG at absolute export coordinates (not centre-relative offsets). */
async function exportShot(page: Page): Promise<Shot> {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const png = PNG.sync.read(await readFile(await (await next).path()))
  return {
    width: png.width,
    height: png.height,
    pixel: (x, y) => {
      const p = (y * png.width + x) * 4
      return [...png.data.subarray(p, p + 4)]
    },
    alphaBox: () => {
      let left = png.width
      let top = png.height
      let right = -1
      let bottom = -1
      let count = 0
      for (let y = 0; y < png.height; y++) {
        for (let x = 0; x < png.width; x++) {
          if (png.data[(y * png.width + x) * 4 + 3] === 0) continue
          count += 1
          if (x < left) left = x
          if (x > right) right = x
          if (y < top) top = y
          if (y > bottom) bottom = y
        }
      }
      return { left, top, right, bottom, count }
    },
  }
}

async function openImages(page: Page, ...files: Fixture[]) {
  await page.goto('/')
  await enterEditor(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await chooser).setFiles(files)
  await expect(page.locator('[data-layer]')).toHaveCount(files.length)
  await expect(page.locator('.operation')).toHaveCount(0)
}

async function actualPixels(page: Page) {
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
}

async function loseOtherPointer(page: Page) {
  await page.locator('canvas.upper-canvas').evaluate((canvas) => {
    canvas.dispatchEvent(
      new PointerEvent('lostpointercapture', { pointerId: 17, pointerType: 'pen' }),
    )
  })
}

async function setNumber(page: Page, label: string, value: string) {
  const field = page.getByLabel(label)
  await field.fill(value)
  await field.press('Enter')
  await expect(field).toHaveValue(value)
}

async function canvasCentre(page: Page) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw new Error('upper canvas is not visible')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const EMPTY = [0, 0, 0, 0]
const QUAD = [
  [240, 60, 40, 255],
  [40, 190, 70, 255],
  [40, 80, 230, 255],
  [235, 210, 30, 255],
]

function quadImage() {
  return makeImage('quad.png', 320, 160, (x, y) => QUAD[(y < 80 ? 0 : 2) + (x < 160 ? 0 : 1)])
}

test('rotated 4:3 crop exports rotated quadrants and undo / redo restore the crop', async ({
  page,
}) => {
  await openImages(page, quadImage())
  await expect(page.getByLabel('图片宽度')).toHaveValue('320')
  await actualPixels(page)
  await setNumber(page, '旋转角度', '90')
  await page.keyboard.press('c')
  await page.getByRole('button', { name: '4:3', exact: true }).click()
  await page.getByRole('button', { name: '应用裁剪' }).click()

  await expect(page.getByLabel('图片宽度')).toHaveValue('213.333')
  await expect(page.getByLabel('图片高度')).toHaveValue('160')
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')
  await expect(page.getByLabel('旋转角度')).toHaveValue('90')

  let shot = await exportShot(page)
  expect(shot.width).toBe(1920)
  expect(shot.height).toBe(1080)
  expect(shot.alphaBox()).toEqual({ left: 880, top: 433, right: 1039, bottom: 646, count: 34240 })
  // A 90-degree rotation maps source top-left to screen top-right, and so on.
  expect(shot.pixel(910, 480)).toEqual(QUAD[2]) // source bottom-left
  expect(shot.pixel(1010, 480)).toEqual(QUAD[0]) // source top-left
  expect(shot.pixel(910, 600)).toEqual(QUAD[3]) // source bottom-right
  expect(shot.pixel(1010, 600)).toEqual(QUAD[1]) // source top-right
  expect(shot.pixel(980, 400)).toEqual(EMPTY)
  expect(shot.pixel(980, 680)).toEqual(EMPTY)

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('图片宽度')).toHaveValue('320')
  await expect(page.getByLabel('旋转角度')).toHaveValue('90')
  shot = await exportShot(page)
  expect(shot.alphaBox()).toEqual({ left: 880, top: 380, right: 1039, bottom: 699, count: 51200 })
  expect(shot.pixel(980, 400)).toEqual(QUAD[0])
  expect(shot.pixel(980, 680)).toEqual(QUAD[1])
  expect(shot.pixel(910, 480)).toEqual(QUAD[2])

  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('图片宽度')).toHaveValue('213.333')
  shot = await exportShot(page)
  expect(shot.pixel(980, 400)).toEqual(EMPTY)
  expect(shot.pixel(910, 480)).toEqual(QUAD[2])
})

test('rotated pointer crop keeps zoom-independent geometry through undo / redo', async ({
  page,
}) => {
  await openImages(page, quadImage())
  await actualPixels(page)
  await setNumber(page, '旋转角度', '90')
  await page.keyboard.press('c')
  const centre = await canvasCentre(page)
  // At 100% a 90-degree layer maps screen (dx, dy) to source u = dy, v = -dx.
  await page.mouse.move(centre.x - 40, centre.y - 80)
  await page.mouse.down()
  await page.mouse.move(centre.x + 80, centre.y + 60, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.press('Enter')

  await expect(page.getByLabel('图片宽度')).toHaveValue('140')
  await expect(page.getByLabel('图片高度')).toHaveValue('120')
  await expect(page.getByLabel('位置 X')).toHaveValue('980')
  await expect(page.getByLabel('位置 Y')).toHaveValue('530')
  await expect(page.getByLabel('旋转角度')).toHaveValue('90')

  let shot = await exportShot(page)
  expect(shot.alphaBox()).toEqual({ left: 920, top: 460, right: 1039, bottom: 599, count: 16800 })
  expect(shot.pixel(940, 490)).toEqual(QUAD[2])
  expect(shot.pixel(1020, 490)).toEqual(QUAD[0])
  expect(shot.pixel(940, 570)).toEqual(QUAD[3])
  expect(shot.pixel(1020, 570)).toEqual(QUAD[1])
  expect(shot.pixel(980, 400)).toEqual(EMPTY)
  expect(shot.pixel(980, 680)).toEqual(EMPTY)

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('图片宽度')).toHaveValue('320')
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  shot = await exportShot(page)
  expect(shot.pixel(980, 400)).toEqual(QUAD[0])
  expect(shot.pixel(980, 680)).toEqual(QUAD[1])

  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('图片宽度')).toHaveValue('140')
  shot = await exportShot(page)
  expect(shot.pixel(980, 400)).toEqual(EMPTY)
})

test('narrow crop at 25% grabs the nearer top-right corner and keeps the bottom-left fixed', async ({
  page,
}) => {
  await openImages(page, solid('narrow.png', 512, 512, QUAD[0]))
  const zoom = page.getByLabel('缩放比例')
  await zoom.click()
  await page.getByRole('menuitem', { name: '25%', exact: true }).click()
  await expect(zoom).toHaveText('25%')
  await page.getByRole('button', { name: '裁剪', exact: true }).click()
  const applyCrop = page.getByRole('button', { name: '应用裁剪' })
  await expect(applyCrop).toBeVisible()
  const centre = await canvasCentre(page)
  await page.mouse.move(centre.x - 32, centre.y - 32)
  await page.mouse.down()
  await page.mouse.move(centre.x - 23, centre.y + 32, { steps: 8 })
  await page.mouse.up()
  await page.mouse.move(centre.x - 23, centre.y - 32)
  await page.mouse.down()
  await page.mouse.move(centre.x + 32, centre.y - 32, { steps: 5 })
  await page.mouse.up()
  await applyCrop.click()

  const cropped = { left: 832, top: 412, right: 1087, bottom: 667, count: 256 * 256 }
  expect((await exportShot(page)).alphaBox()).toEqual(cropped)
  await expect(page.getByLabel('图片宽度')).toHaveValue('256')
  await expect(page.getByLabel('图片高度')).toHaveValue('256')
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')

  await page.keyboard.press('Control+z')
  const original = { left: 704, top: 284, right: 1215, bottom: 795, count: 512 * 512 }
  expect((await exportShot(page)).alphaBox()).toEqual(original)
  await page.keyboard.press('Control+y')
  expect((await exportShot(page)).alphaBox()).toEqual(cropped)
})

test.describe('crop at fractional display scale', () => {
  test.use({ viewport: { width: 1321, height: 861 }, deviceScaleFactor: 1.25 })

  test('rotated crop keeps exact CSS distances on an odd-sized canvas', async ({ page }) => {
    await openImages(page, quadImage())
    await actualPixels(page)
    await setNumber(page, '旋转角度', '90')
    await page.keyboard.press('c')
    const applyCrop = page.getByRole('button', { name: '应用裁剪' })
    await expect(applyCrop).toBeVisible()
    const centre = await canvasCentre(page)
    await page.mouse.move(centre.x - 32, centre.y - 32)
    await page.mouse.down()
    await loseOtherPointer(page)
    await page.mouse.move(centre.x + 16, centre.y - 24, { steps: 4 })
    await page.mouse.up()
    await page.mouse.down()
    await page.mouse.move(centre.x + 16, centre.y + 32, { steps: 4 })
    await page.mouse.up()
    await applyCrop.click()

    await expect(page.getByLabel('图片宽度')).toHaveValue('64')
    await expect(page.getByLabel('图片高度')).toHaveValue('48')
    expect((await exportShot(page)).alphaBox()).toEqual({
      left: 928,
      top: 508,
      right: 975,
      bottom: 571,
      count: 48 * 64,
    })
  })
})

test('diamond mask clips exported pixels and undo / redo toggle the mask', async ({ page }) => {
  const red = [220, 40, 70, 255]
  const green = [30, 180, 90, 255]
  const blue = [40, 90, 230, 255]
  const band = makeImage('band.png', 180, 300, (_x, y) => (y < 100 ? red : y < 200 ? green : blue))
  await openImages(page, band)
  await page.getByText('形状蒙版', { exact: true }).click()
  await page.getByRole('button', { name: '菱形', exact: true }).click()
  await expect(page.getByLabel('内部缩放')).toHaveValue('100')

  let shot = await exportShot(page)
  expect(shot.pixel(960, 450)).toEqual(red)
  expect(shot.pixel(1010, 450)).toEqual(EMPTY)
  expect(shot.pixel(880, 540)).toEqual(green)
  expect(shot.pixel(1000, 600)).toEqual(blue)
  expect(shot.pixel(1030, 600)).toEqual(EMPTY)

  await page.keyboard.press('Control+z')
  shot = await exportShot(page)
  expect(shot.pixel(1010, 450)).toEqual(red)
  expect(shot.pixel(1030, 600)).toEqual(blue)

  await page.keyboard.press('Control+y')
  shot = await exportShot(page)
  expect(shot.pixel(1010, 450)).toEqual(EMPTY)
  expect(shot.pixel(960, 450)).toEqual(red)
})

test('Ctrl+Alt inner drag on an ellipse mask is one undo step and mask removal restores the photo', async ({
  page,
}) => {
  const red = [210, 50, 60, 255]
  const green = [40, 170, 90, 255]
  const blue = [50, 100, 230, 255]
  const band = makeImage('ellipse-band.png', 200, 240, (_x, y) =>
    y < 80 ? red : y < 160 ? green : blue,
  )
  await openImages(page, band)
  await page.getByText('形状蒙版', { exact: true }).click()
  await page.getByRole('button', { name: '椭圆形', exact: true }).click()
  await actualPixels(page)
  await expect(page.getByLabel('内部垂直偏移')).toHaveValue('0')

  let shot = await exportShot(page)
  expect(shot.pixel(960, 435)).toEqual(red)
  expect(shot.pixel(960, 515)).toEqual(green)
  expect(shot.pixel(960, 585)).toEqual(blue)
  expect(shot.pixel(900, 430)).toEqual(EMPTY)
  expect(shot.pixel(1040, 650)).toEqual(EMPTY)

  const centre = await canvasCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.keyboard.down('Control')
  await page.keyboard.down('Alt')
  await page.mouse.down()
  await loseOtherPointer(page)
  await page.mouse.move(centre.x, centre.y + 30, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.keyboard.up('Control')

  await expect(page.getByLabel('内部垂直偏移')).toHaveValue('12.5')
  shot = await exportShot(page)
  expect(shot.pixel(960, 435)).toEqual(EMPTY)
  expect(shot.pixel(960, 515)).toEqual(red)
  expect(shot.pixel(960, 585)).toEqual(green)
  expect(shot.pixel(960, 645)).toEqual(blue)
  expect(shot.pixel(900, 430)).toEqual(EMPTY)

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('内部垂直偏移')).toHaveValue('0')
  shot = await exportShot(page)
  expect(shot.pixel(960, 435)).toEqual(red)
  expect(shot.pixel(960, 515)).toEqual(green)
  expect(shot.pixel(960, 585)).toEqual(blue)

  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('内部垂直偏移')).toHaveValue('12.5')
  await page.getByRole('button', { name: '移除蒙版并重置内容' }).click()
  await expect(page.getByLabel('内部垂直偏移')).toHaveCount(0)
  await expect(
    page.getByText('当前无蒙版。选择上方形状后，可独立调整蒙版和内部图片。'),
  ).toBeVisible()
  shot = await exportShot(page)
  expect(shot.pixel(900, 430)).toEqual(red)
  expect(shot.pixel(1040, 650)).toEqual(blue)
  expect(shot.pixel(960, 435)).toEqual(red)
  expect(shot.pixel(960, 645)).toEqual(blue)

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('内部垂直偏移')).toHaveValue('12.5')
  shot = await exportShot(page)
  expect(shot.pixel(960, 435)).toEqual(EMPTY)
})

test('group / ungroup and a locked group protect its members from edits', async ({ page }) => {
  const coral = [232, 96, 80, 255]
  const teal = [30, 170, 160, 255]
  const gold = [245, 190, 40, 255]
  await openImages(
    page,
    solid('coral.png', 96, 64, coral),
    solid('teal.png', 64, 96, teal),
    solid('gold.png', 80, 80, gold),
  )
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  await expect(active).toHaveCount(1)

  await page.getByText('coral.png', { exact: true }).click()
  await page.getByText('teal.png', { exact: true }).click({ modifiers: ['Control'] })
  await expect(active).toHaveCount(2)
  await page.keyboard.press('Control+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(2)

  const coralRow = rows.filter({ hasText: 'coral.png' })
  await coralRow.getByLabel('锁定组合').click()
  await expect(page.getByLabel('解锁组合')).toHaveCount(2)
  await expect(page.getByText('选择包含锁定图层，请先解锁。')).toBeVisible()
  await expect(active).toHaveCount(2)

  // Locked layers survive duplicate / delete / nudge shortcuts.
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Delete')
  await page.keyboard.press('ArrowRight')
  await expect(rows).toHaveCount(3)
  await expect(active).toHaveCount(2)

  await page.getByLabel('解锁组合').first().click()
  await expect(page.getByLabel('锁定组合')).toHaveCount(2)
  await expect(page.getByText('选择包含锁定图层，请先解锁。')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(active).toHaveCount(0)

  await page.getByText('coral.png', { exact: true }).click()
  await expect(active).toHaveCount(2)
  await page.keyboard.press('Control+Shift+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByText('coral.png', { exact: true }).click()
  await expect(active).toHaveCount(1)
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')
  await expect(page.getByLabel('图片宽度')).toHaveValue('96')

  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('组合成员')).toHaveCount(2)
  await page.keyboard.press('Control+y')
  await expect(page.getByLabel('组合成员')).toHaveCount(0)
})

test('mixed visibility cannot be grouped and hidden layers escape Ctrl+A and Delete', async ({
  page,
}) => {
  const coral = [232, 96, 80, 255]
  const teal = [30, 170, 160, 255]
  const gold = [245, 190, 40, 255]
  await openImages(
    page,
    solid('coral.png', 96, 64, coral),
    solid('teal.png', 64, 96, teal),
    solid('gold.png', 80, 80, gold),
  )
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  const alphaRow = rows.filter({ hasText: 'coral.png' })
  const betaRow = rows.filter({ hasText: 'teal.png' })

  await alphaRow.getByLabel('隐藏图层').click()
  await expect(alphaRow).toHaveAttribute('data-hidden', 'true')
  await page.getByText('coral.png', { exact: true }).click()
  await page.getByText('teal.png', { exact: true }).click({ modifiers: ['Control'] })
  await expect(active).toHaveCount(2)
  await expect(page.getByText('组合前请统一所选图层的显隐状态。')).toBeVisible()
  const groupButton = page.getByRole('button', { name: '组合', exact: true })
  await expect(groupButton).toBeDisabled()
  await page.keyboard.press('Control+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(0)

  await alphaRow.getByLabel('显示图层').click()
  await expect(alphaRow).toHaveAttribute('data-hidden', 'false')
  await expect(page.getByText('组合前请统一所选图层的显隐状态。')).toHaveCount(0)
  await expect(groupButton).toBeEnabled()
  await groupButton.click()
  await expect(page.getByLabel('组合成员')).toHaveCount(2)

  await alphaRow.getByLabel('隐藏组合').click()
  await expect(alphaRow).toHaveAttribute('data-hidden', 'true')
  await expect(betaRow).toHaveAttribute('data-hidden', 'true')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+a')
  await expect(active).toHaveCount(1)
  await expect(active).toContainText('gold.png')
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(2)
  await expect(alphaRow).toHaveAttribute('data-hidden', 'true')
  await expect(betaRow).toHaveAttribute('data-hidden', 'true')
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(3)
})

test('1F 图层标题删除后选中下层，继续删除到底时清空选择并保留上层', async ({ page }) => {
  await openImages(
    page,
    solid('bottom.png', 80, 60, QUAD[0]),
    solid('middle.png', 100, 60, QUAD[1]),
    solid('top.png', 120, 60, QUAD[2]),
  )
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true] .ps-name')
  const remove = page.locator('.ps-layers h2').getByRole('button', { name: /^删除图层/ })
  await rows.getByText('middle.png', { exact: true }).click()
  await remove.click()
  await expect(rows.locator('.ps-name')).toHaveText(['top.png', 'bottom.png'])
  await expect(active).toHaveText(['bottom.png'])
  await expect(page.getByLabel('图片宽度')).toHaveValue('80')
  await remove.click()
  await expect(rows.locator('.ps-name')).toHaveText(['top.png'])
  await expect(active).toHaveCount(0)
  await expect(remove).toBeDisabled()
  await page.keyboard.press('Control+z')
  await expect(active).toHaveText(['bottom.png'])
  await page.keyboard.press('Control+y')
  await expect(rows.locator('.ps-name')).toHaveText(['top.png'])
  await expect(active).toHaveCount(0)
})

test('1F Delete 逆序多选从最高被删层向下跳过锁定和隐藏层，回选整组', async ({ page }) => {
  const names = ['low', 'group-a', 'group-b', 'hidden', 'locked', 'high', 'above']
  await openImages(page, ...names.map((name, i) => solid(`${name}.png`, 64 + i, 48, QUAD[i % 4])))
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true] .ps-name')
  const row = (name: string) => rows.filter({ hasText: `${name}.png` })
  await row('group-a').locator('.ps-name').click()
  await row('group-b')
    .locator('.ps-name')
    .click({ modifiers: ['Control'] })
  await page.keyboard.press('Control+g')
  await expect(rows.getByLabel('组合成员')).toHaveCount(2)
  await row('hidden').getByLabel('隐藏图层').click()
  await row('locked').getByLabel('锁定图层').click()
  await expect(row('hidden')).toHaveAttribute('data-hidden', 'true')
  await expect(row('locked').getByLabel('解锁图层')).toBeVisible()
  await row('locked').locator('.ps-name').click()
  await row('high')
    .locator('.ps-name')
    .click({ modifiers: ['Control'] })
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(names.length)
  await expect(active).toHaveText(['high.png', 'locked.png'])

  // 最后点击的是最底层，只有从最高被删层向下扫描才能找到组合。
  await row('high').locator('.ps-name').click()
  await row('low')
    .locator('.ps-name')
    .click({ modifiers: ['Control'] })
  await expect(active).toHaveText(['high.png', 'low.png'])
  await page.keyboard.press('Delete')
  const survivors = ['above.png', 'locked.png', 'hidden.png', 'group-b.png', 'group-a.png']
  await expect(rows.locator('.ps-name')).toHaveText(survivors)
  await expect(active).toHaveText(['group-b.png', 'group-a.png'])
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(names.length)
  await expect(active).toHaveText(['high.png', 'low.png'])
  await page.keyboard.press('Control+y')
  await expect(rows.locator('.ps-name')).toHaveText(survivors)
  await expect(active).toHaveText(['group-b.png', 'group-a.png'])
})

test('snap to board centre, Alt bypass, and layer reorder with undo', async ({ page }) => {
  const slate = [230, 120, 70, 255]
  const aqua = [40, 150, 220, 255]
  await openImages(page, solid('slate.png', 120, 80, slate), solid('aqua.png', 80, 120, aqua))
  await expect(page.getByLabel('位置 X')).toHaveValue('987')
  await expect(page.getByLabel('位置 Y')).toHaveValue('567')
  await actualPixels(page)
  const centre = await canvasCentre(page)

  // Move within 3px of the board centre: both axes snap to 960 / 540.
  await page.mouse.move(centre.x + 27, centre.y + 27)
  await page.mouse.down()
  await page.mouse.move(centre.x + 3, centre.y + 3, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')

  // Alt bypasses snapping: the same 3px offset must stay at 957 instead of returning to 960.
  await page.keyboard.down('Alt')
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x - 3, centre.y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(page.getByLabel('位置 X')).toHaveValue('957')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')

  // Without Alt, 963 snaps back to 960.
  await page.mouse.move(centre.x - 3, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x + 3, centre.y, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')

  let shot = await exportShot(page)
  expect(shot.pixel(960, 540)).toEqual(aqua)

  const rows = page.locator('[data-layer]')
  await expect(rows.first()).toContainText('aqua.png')
  const gripBox = await rows.first().getByLabel('拖动排序').boundingBox()
  const slateBox = await rows.filter({ hasText: 'slate.png' }).boundingBox()
  if (!gripBox || !slateBox) throw new Error('layer rows are not visible')
  await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(slateBox.x + slateBox.width / 2, slateBox.y + slateBox.height - 4, {
    steps: 8,
  })
  await page.mouse.up()
  await expect(rows.first()).toContainText('slate.png')
  shot = await exportShot(page)
  expect(shot.pixel(960, 540)).toEqual(slate)

  await page.keyboard.press('Control+z')
  await expect(rows.first()).toContainText('aqua.png')
  shot = await exportShot(page)
  expect(shot.pixel(960, 540)).toEqual(aqua)
})

test('internal copy/paste and external image paste use only synthetic clipboard data', async ({
  page,
}) => {
  const magenta = [210, 60, 170, 255]
  const mint = [70, 220, 120, 255]
  await openImages(page, solid('magenta.png', 120, 80, magenta))
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  await expect(active).toHaveCount(1)

  // Only DataTransfer and ClipboardEvent are used; navigator.clipboard is never touched.
  const clipboard = await page.evaluateHandle(() => new DataTransfer())
  const send = (action: 'copy' | 'cut' | 'paste') =>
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
  let shot = await exportShot(page)
  expect(shot.pixel(1030, 590)).toEqual(magenta)
  expect(shot.pixel(1050, 510)).toEqual(EMPTY)

  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(1)
  shot = await exportShot(page)
  expect(shot.pixel(1030, 590)).toEqual(EMPTY)
  await page.keyboard.press('Control+y')
  await expect(rows).toHaveCount(2)
  shot = await exportShot(page)
  expect(shot.pixel(1030, 590)).toEqual(magenta)

  await clipboard.evaluate(
    (data, bytes) => {
      data.items.add(new File([new Uint8Array(bytes)], 'external-paste.png', { type: 'image/png' }))
    },
    Array.from(solid('external-paste.png', 60, 60, mint).buffer),
  )
  expect(await send('paste')).toBe(true)
  await expect(rows).toHaveCount(3)
  await expect(page.locator('.operation')).toHaveCount(0)
  await expect(active).toHaveCount(1)
  await expect(active).toContainText('external-paste.png')
  await expect(page.getByLabel('图片宽度')).toHaveValue('60')
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')
  shot = await exportShot(page)
  expect(shot.pixel(960, 540)).toEqual(mint)
  expect(shot.pixel(1010, 550)).toEqual(magenta)
  await clipboard.dispose()
})

test('keyboard 1 fires immediately when the import operation leaves the DOM', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  const fitZoom = (await page.getByLabel('缩放比例').textContent())?.trim() ?? ''
  expect(fitZoom).toMatch(/^\d+(\.\d+)?%$/)
  await page.evaluate(() => {
    const holder = window as typeof window & {
      __qaImportRace?: { seen: boolean; fired: boolean }
    }
    const state = { seen: false, fired: false }
    holder.__qaImportRace = state
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (
            node instanceof Element &&
            (node.matches('.operation') || node.querySelector('.operation'))
          ) {
            state.seen = true
          }
        }
      }
      if (state.seen && !state.fired && !document.querySelector('.operation')) {
        state.fired = true
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }),
        )
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })

  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await chooser).setFiles([solid('race.png', 120, 120, [90, 200, 140, 255])])
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  const race = await page.evaluate(
    () =>
      (window as typeof window & { __qaImportRace?: { seen: boolean; fired: boolean } })
        .__qaImportRace,
  )
  expect(race).toEqual({ seen: true, fired: true })
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
  await page.keyboard.press('0')
  await expect(page.getByLabel('缩放比例')).toHaveText(fitZoom)
  await page.keyboard.press('1')
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
})
