import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { button, clear, download, field, green, number, seed, settings } from './png-helpers'

type Point = readonly [number, number]
type Region = readonly [number, number, number, number]
const names = ['区域 X', '区域 Y', '区域宽度', '区域高度']
const preview = (page: Page) => page.locator('canvas[aria-label="画板合成预览"]')
const box = (page: Page) => page.locator('.ps-region-box')

test.use({ deviceScaleFactor: 1.5 })

async function bounds(target: Locator) {
  const rect = await target.boundingBox()
  if (!rect) throw Error(`不可见：${target}`)
  return rect
}

async function openArea(page: Page, format: 'PNG' | 'JPEG' | 'WebP' = 'PNG') {
  await settings(page, format)
  await button(page, '指定区域').click()
  await preview(page).scrollIntoViewIfNeeded()
  await expect(preview(page)).toBeInViewport({ ratio: 0.99 })
}

async function expectArea(page: Page, region: Region, [w, h]: Point = [320, 160]) {
  await Promise.all(
    names.map((name, i) => expect(field(page, name)).toHaveValue(String(region[i]))),
  )
  const [canvas, selection] = await Promise.all([bounds(preview(page)), bounds(box(page))])
  const actual = [selection.x - canvas.x, selection.y - canvas.y, selection.width, selection.height]
  for (const [i, value] of region.entries()) {
    const css = value * (i % 2 ? canvas.height / h : canvas.width / w)
    expect(Math.abs(actual[i] - css), `${names[i]} 的选框偏差（CSS px）`).toBeLessThan(1)
  }
}

async function enterArea(page: Page, region: Region) {
  for (const i of [2, 3, 0, 1]) await field(page, names[i]).fill(String(region[i]))
  await expectArea(page, region)
}

// 指针用 CSS 像素；预览缓冲的实际分辨率只用于读回颜色。
async function coordinates(page: Page) {
  await preview(page).scrollIntoViewIfNeeded()
  const { x, y, width, height } = await bounds(preview(page))
  return ([u, v]: Point) => [x + (u * width) / 320, y + (v * height) / 160] as const
}

async function drag(page: Page, start: Point, end: Point, shift = false) {
  const point = await coordinates(page)
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.move(...point(start))
  await page.mouse.down()
  await page.mouse.move(...point(end), { steps: 6 })
  await page.mouse.up()
  if (shift) await page.keyboard.up('Shift')
}

test('6B 窄窗反向框选、框外及 Shift 重画，越界移动后 2× 导出原图像素', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await seed(page)
  await openArea(page)
  await expectArea(page, [0, 0, 320, 160])
  await drag(page, [240, 120], [96, 36])
  await expectArea(page, [96, 36, 144, 84])
  await drag(page, [48, 128], [208, 32])
  await expectArea(page, [48, 32, 160, 96])
  await drag(page, [176, 104], [112, 64], true)
  await expectArea(page, [112, 64, 64, 40])
  await drag(page, [144, 84], [332, 172])
  await expectArea(page, [256, 120, 64, 40])
  await drag(page, [288, 140], [-12, -12])
  await expectArea(page, [0, 0, 64, 40])
  await drag(page, [32, 20], [168, 80])
  await expectArea(page, [136, 60, 64, 40])
  await button(page, '2×').click()
  const { at } = await download(page, 128, 80)
  expect(at(0, 7)).toEqual(clear)
  for (let x = 0; x < 48; x++) expect(at(x, 8)).toEqual(x % 2 ? [0, 0, 255, 255] : [255, 0, 0, 255])
  expect(at(48, 8)).toEqual(green)
  expect(at(111, 71)).toEqual(green)
  expect(at(112, 71)).toEqual(clear)
  expect(at(111, 72)).toEqual(clear)
})

test('6B 数字定位后逐个拖八柄，单边忽略横向扰动，拖出画板和越过对角均限位', async ({ page }) => {
  await seed(page)
  await openArea(page)
  await enterArea(page, [80, 40, 120, 72])
  await preview(page).scrollIntoViewIfNeeded()
  const canvas = await bounds(preview(page))
  for (const [handle, dx, dy, expected] of [
    ['n', 16, -8, [80, 32, 120, 80]],
    ['ne', 12, -6, [80, 26, 132, 86]],
    ['e', -8, 13, [80, 26, 124, 86]],
    ['se', 16, 8, [80, 26, 140, 94]],
    ['s', -32, 12, [80, 26, 140, 106]],
    ['sw', -24, -4, [56, 26, 164, 102]],
    ['w', 4, -5, [60, 26, 160, 102]],
    ['nw', 12, 6, [72, 32, 148, 96]],
    ['nw', -84, -44, [0, 0, 220, 128]],
    ['se', -232, -140, [0, 0, 1, 1]],
  ] as const) {
    const grip = await bounds(page.getByRole('dialog').locator(`[data-handle="${handle}"]`))
    // 有意偏离柄中心，检验按位移调整而非把边缘吸到按下点。
    const x = grip.x + grip.width / 2 + 2
    const y = grip.y + grip.height / 2 - 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + (dx * canvas.width) / 320, y + (dy * canvas.height) / 160, {
      steps: 5,
    })
    await page.mouse.up()
    await expectArea(page, expected)
  }
  await page.keyboard.down('Alt')
  await drag(page, [40, 40], [56, 52])
  await page.keyboard.up('Alt')
  await expectArea(page, [16, 12, 1, 1])
  expect((await download(page, 1, 1)).at(0, 0)).toEqual(clear)
})

test('6B 拖动期间实时同步，失焦和指针取消回滚，后续移动与松手不再改框', async ({ page }) => {
  await seed(page)
  await openArea(page)
  const original = [40, 36, 112, 72] as const
  await enterArea(page, original)
  const point = await coordinates(page)
  for (const event of ['blur', 'pointercancel']) {
    await page.mouse.move(...point([96, 72]))
    await page.mouse.down()
    await page.mouse.move(...point([146, 96]), { steps: 5 })
    await expectArea(page, [90, 60, 112, 72])
    if (event === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    else {
      await page.evaluate(() => {
        const owner = [...document.querySelectorAll('*')].find((el) => el.hasPointerCapture(1))
        if (!owner) throw Error('拖动时未捕获鼠标')
        owner.dispatchEvent(
          new PointerEvent('pointercancel', {
            bubbles: true,
            pointerId: 1,
            isPrimary: true,
            pointerType: 'mouse',
          }),
        )
      })
    }
    await expectArea(page, original)
    await page.mouse.move(...point([210, 110]))
    await page.mouse.up()
    await expectArea(page, original)
  }
  await drag(page, [240, 96], [334, -10])
  await expectArea(page, [240, 0, 80, 96])
})

test('6B 预览与整板 PNG 对照：锁定图片、打码、蒙版、文字和背景，隐藏图层不出图', async ({
  page,
}) => {
  await seed(page)
  await button(page, '实际像素 (1)').click()
  await button(page, '打码 (R)').click()
  const workspace = await bounds(page.locator('canvas.upper-canvas'))
  const cx = workspace.x + workspace.width / 2
  const cy = workspace.y + workspace.height / 2
  await page.mouse.move(cx - 12, cy - 8)
  await page.mouse.down()
  await page.mouse.move(cx + 8, cy + 8, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await button(page, '形状蒙版').click()
  await button(page, '椭圆形').click()
  await button(page, '复制图层 (Ctrl+D)').click()
  await number(page, '位置 X', 260)
  await number(page, '位置 Y', 80)
  const layers = page.locator('[data-layer]')
  await layers.first().getByRole('button', { name: '隐藏图层' }).click()
  await layers.last().getByRole('button', { name: '锁定图层' }).click()
  await button(page, '添加文字 (T)').click()
  await page.mouse.click(cx - 104, cy)
  await field(page, '文字内容').fill('H')
  await number(page, '字号', 64)
  await button(page, '加粗').click()
  await field(page, '文字颜色').fill('#ff0066')
  await field(page, '文字背景').check()
  await field(page, '背景颜色').fill('#0066ff')
  await button(page, '放大').click()
  await expect(field(page, '缩放比例')).not.toHaveText('100%')
  const { at } = await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  // 从实际字形中找纯色内点，避开字体回退和预览缩放的抗锯齿边缘。
  function interior(color: number[]): Point {
    const same = (x: number, y: number) => at(x, y).every((value, i) => value === color[i])
    for (let y = 32; y < 128; y++)
      for (let x = 12; x < 100; x++)
        if ([-3, 0, 3].every((u) => [-3, 0, 3].every((v) => same(x + u, y + v)))) return [x, y]
    throw Error(`文字或背景未绘制：${color}`)
  }
  const samples: Point[] = [
    [160, 80],
    [178, 80],
    [130, 66],
    [260, 80],
    [304, 140],
    interior([255, 0, 102, 255]),
    interior([0, 102, 255, 255]),
  ]
  const expected = samples.map(([x, y]) => at(x, y))
  expect(expected.slice(0, 5)).toEqual([[17, 17, 17, 255], green, clear, clear, clear])
  await openArea(page)
  // 选区仅覆盖隐藏图，画板其他位置仍须保持完整合成。
  await enterArea(page, [224, 56, 72, 48])
  await expect
    .poll(() =>
      preview(page).evaluate((canvas: HTMLCanvasElement, points) => {
        const ctx = canvas.getContext('2d')!
        return points.map(([x, y]) =>
          Array.from(
            ctx.getImageData(
              Math.floor(((x + 0.5) * canvas.width) / 320),
              Math.floor(((y + 0.5) * canvas.height) / 160),
              1,
              1,
            ).data,
          ),
        )
      }, samples),
    )
    .toEqual(expected)
  expect((await download(page, 72, 48)).data.every((value) => value === 0)).toBe(true)
})

test('6B 仅成功区域跨格式、换选和编辑保留，取消、整板导出、失败重试不覆盖', async ({ page }) => {
  await seed(page)
  const saved = [134, 58, 66, 40] as const
  await openArea(page)
  await enterArea(page, saved)
  await button(page, '2×').click()
  await download(page, 132, 80)
  await button(page, '画布属性').click()
  await openArea(page, 'WebP')
  await expectArea(page, saved)
  await field(page, '区域 X').fill('16')
  await button(page, '取消').click()
  await page.locator('[data-layer] .ps-name').click()
  await number(page, '位置 X', 155)
  await openArea(page)
  await expectArea(page, saved)
  await field(page, '区域 X').fill('88')
  await button(page, '整个画板').click()
  await download(page, 320, 160)
  await openArea(page)
  await expectArea(page, saved)
  await field(page, '区域 X').fill('78')
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      HTMLCanvasElement.prototype.toBlob = original
      callback(null)
    }
  })
  await button(page, '确认导出').click()
  await expect(page.locator('.notice')).toContainText('PNG 编码失败')
  await settings(page)
  await expectArea(page, [78, 58, 66, 40])
  await page.keyboard.press('Escape')
  await openArea(page)
  await expectArea(page, saved)
  await button(page, '取消').click()
  await page.keyboard.press('Control+z')
  await expect(field(page, '位置 X')).toHaveValue('160')
})

test('6B 同一窗口重开相同项目和新建均清除上个项目的成功区域', async ({ page }) => {
  await seed(page)
  await openArea(page)
  await enterArea(page, [120, 48, 80, 64])
  await download(page, 80, 64)
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const buffer = await readFile(await (await saving).path())
  await expect(page.locator('.operation')).toHaveCount(0)
  page.once('dialog', (dialog) => dialog.accept())
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (await opening).setFiles({ name: '重开.pixproj', mimeType: 'application/zip', buffer })
  await expect(page.locator('header').getByText('重开.pixproj')).toBeVisible()
  await openArea(page)
  await expectArea(page, [0, 0, 320, 160])
  await enterArea(page, [48, 24, 192, 100])
  await download(page, 192, 100)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await page.keyboard.press('Control+n')
  await expect(field(page, '画布宽度')).toHaveValue('1920')
  await openArea(page)
  await expectArea(page, [0, 0, 1920, 1080], [1920, 1080])
})
