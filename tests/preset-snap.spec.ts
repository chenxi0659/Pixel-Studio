import { expect, test, type Page } from '@playwright/test'
import { button, field, number, seed } from './png-helpers'

test.use({ deviceScaleFactor: 2 })
const magnet = (page: Page) => button(page, '智能吸附 (Alt 暂停)')
type Box = { x: number; y: number; half: number }

test.beforeEach(async ({ page }) => {
  await seed(page)
  await button(page, '复制图层 (Ctrl+D)').click()
  await page.keyboard.press('Control+a')
  await button(page, '快速拼图').click()
  await page.getByRole('dialog').getByRole('button', { name: '左右等分' }).click()
  await expect(button(page, '应用预设')).toBeVisible()
})

// The 320×160 board contains two adjacent 160×160 openings, each with a
// 320×160 picture. The parent scales about the board centre.
async function opening(page: Page, side: 'left' | 'right', scale = 1): Promise<Box> {
  const board = (await page.locator('.ps-board-overlay').boundingBox())!
  const half = (board.height * scale) / 2
  return {
    x: board.x + board.width / 2 + (side === 'left' ? -half : half),
    y: board.y + board.height / 2,
    half,
  }
}

async function drag(page: Page, box: Box, dx: number, dy: number) {
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + dx, box.y + dy, { steps: 5 })
}

async function offsets(page: Page, x: number, y: number) {
  await expect(field(page, '图片水平偏移')).toHaveValue(String(x))
  await expect(field(page, '图片垂直偏移')).toHaveValue(String(y))
}

// Sample actual Fabric pixels, not a guide state flag. Reject any pink
// outside the active opening, including the adjacent image and workspace.
async function lines(page: Page, box: Box, vertical?: number, horizontal?: number) {
  await expect
    .poll(() =>
      page.locator('canvas.lower-canvas').evaluate(
        (canvas: HTMLCanvasElement, { box, vertical, horizontal }) => {
          const rect = canvas.getBoundingClientRect()
          const d = devicePixelRatio
          const cx = (box.x - rect.left) * d,
            cy = (box.y - rect.top) * d,
            half = box.half * d
          const { width, height } = canvas
          const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
          let outside = 0,
            v = 0,
            h = 0,
            other = 0
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] !== 236 || data[i + 1] !== 72 || data[i + 2] !== 153 || data[i + 3] !== 255)
              continue
            const x = ((i / 4) % width) + 0.5 - cx
            const y = Math.floor(i / 4 / width) + 0.5 - cy
            if (Math.abs(x) > half || Math.abs(y) > half) outside++
            else if (vertical !== undefined && Math.abs(x - vertical * half) <= d) v++
            else if (horizontal !== undefined && Math.abs(y - horizontal * half) <= d) h++
            else other++
          }
          return { outside, other, vertical: v > half, horizontal: h > half }
        },
        { box, vertical, horizontal },
      ),
    )
    .toEqual({
      outside: 0,
      other: 0,
      vertical: vertical !== undefined,
      horizontal: horizontal !== undefined,
    })
}

test('预设磁吸 · 应用前中心对齐，静止按放 Alt 立即切换，Esc 回退并清线', async ({ page }) => {
  await button(page, '图片').click()
  await expect(magnet(page)).toHaveAttribute('aria-pressed', 'true')
  await number(page, '图片水平偏移', -20)
  await number(page, '图片垂直偏移', -15)
  const box = await opening(page, 'left')
  expect(box.half).toBe(80)
  await drag(page, box, 24, 18)
  await offsets(page, 0, 0)
  await lines(page, box, 0, 0)
  await page.keyboard.down('Alt')
  await offsets(page, 4, 3)
  await lines(page, box)
  await page.keyboard.up('Alt')
  await offsets(page, 0, 0)
  await lines(page, box, 0, 0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await offsets(page, -20, -15)
  await lines(page, box)
  await button(page, '取消').click()
  await expect(page.locator('[data-layer]')).toHaveCount(2)
})

test('预设磁吸 · 父层 50%、视图 150% 下四边按 CSS 像素判断，一次撤销清线', async ({ page }) => {
  await button(page, '应用预设').click()
  await number(page, '预设宽度', 160)
  await button(page, '缩放比例').click()
  await page.getByRole('menuitem', { name: '150%' }).click()
  await page.locator('[data-preset-window] .ps-name').nth(1).click()
  await number(page, '图片缩放', 75)
  const box = await opening(page, 'right', 0.5)
  expect(box.half).toBe(60)
  // A 240×120 photo inside 160×160 aligns at ±40 and ±20 locally.
  // Four CSS pixels are 5⅓ local pixels and eight device pixels.
  for (const sign of [1, -1]) {
    await drag(page, box, 26 * sign, 11 * sign)
    await offsets(page, 40 * sign, 20 * sign)
    await lines(page, box, -sign, sign)
    await page.mouse.up()
    await offsets(page, 40 * sign, 20 * sign)
    await lines(page, box)
    await page.keyboard.press('Control+z')
    await offsets(page, 0, 0)
    await expect(field(page, '图片缩放')).toHaveValue('75')
    await lines(page, box)
  }
  // Exactly five CSS pixels is outside the attraction band.
  await drag(page, box, 25, 10)
  await offsets(page, 33.333, 13.333)
  await lines(page, box)
  await page.mouse.up()
  await page.keyboard.press('Control+z')
  await magnet(page).click()
  await expect(magnet(page)).toHaveAttribute('aria-pressed', 'false')
  await drag(page, box, 26, 11)
  await offsets(page, 34.667, 14.667)
  await lines(page, box)
  await page.mouse.up()
  await magnet(page).click()
  await expect(magnet(page)).toHaveAttribute('aria-pressed', 'true')
})

test('预设磁吸 · 窗口中心滚轮回缩精确贴边，一次撤销恢复起始大小', async ({ page }) => {
  await button(page, '应用预设').click()
  await page.locator('[data-preset-window] .ps-name').first().click()
  await number(page, '图片缩放', 120)
  // Ensure the centre is representable by a real integer wheel event.
  const before = await opening(page, 'left')
  const viewport = page.viewportSize()!
  if (!Number.isInteger(before.x) || !Number.isInteger(before.y)) {
    await page.setViewportSize({
      width: viewport.width + Number(!Number.isInteger(before.x)),
      height: viewport.height + Number(!Number.isInteger(before.y)),
    })
    await expect
      .poll(async () => {
        const p = await opening(page, 'left')
        return Number.isInteger(p.x) && Number.isInteger(p.y)
      })
      .toBe(true)
  }
  const box = await opening(page, 'left')
  await page.mouse.move(box.x, box.y)
  // Raw 120% × exp(-90 × .0018) ≈ 102.05%, leaving a 1.64 CSS px gap.
  // Explicit CSS delta avoids Chromium scaling DevTools input by DPR.
  await page.locator('canvas.upper-canvas').evaluate((canvas, { x, y }) => {
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        clientX: x,
        clientY: y,
        deltaY: 90,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, box)
  await expect(field(page, '图片缩放')).toHaveValue('100')
  await expect(button(page, '退出编辑')).toBeEnabled()
  await offsets(page, 0, 0)
  await lines(page, box)
  await page.keyboard.press('Control+z')
  await expect(field(page, '图片缩放')).toHaveValue('120')
  await lines(page, box)
})
