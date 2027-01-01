import { expect, test, type Page } from '@playwright/test'
import { button, clear, download, field, green, seed } from './png-helpers'

async function dragAndVerify(page: Page, cx: number, cy: number) {
  const x = cx + 10
  const y = cy
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 80, y + 40, { steps: 8 })
  await page.mouse.up()
  const moved = await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  expect(moved.at(170, 80)).toEqual(clear)
  expect(moved.at(271, 135)).toEqual(green)
  expect(moved.at(272, 135)).toEqual(clear)
  expect(moved.at(271, 136)).toEqual(clear)
  return moved
}

test('同窗口跨屏时，CSS 尺寸不变也刷新两层画布并保持拖动坐标', async ({ page }) => {
  await seed(page)
  await button(page, '实际像素 (1)').click()
  const canvas = page.locator('.upper-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw Error('画布不可见')
  const session = await page.context().newCDPSession(page)
  const viewport = page.viewportSize()!
  const png = () => download(page, 320, 160, () => page.keyboard.press('Control+e'))
  const original = await png()
  for (const deviceScaleFactor of [1.25, 2, 1.5, 1]) {
    await session.send('Emulation.setDeviceMetricsOverride', {
      ...viewport,
      deviceScaleFactor,
      mobile: false,
    })
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(deviceScaleFactor)
    // CDP overrides can change the ratio without dispatching a media query event.
    // The very first press must already use the new scale.
    await dragAndVerify(page, box.x + box.width / 2, box.y + box.height / 2)
    const dimensions = [
      Math.floor(box.width * deviceScaleFactor),
      Math.floor(box.height * deviceScaleFactor),
    ]
    await expect
      .poll(() =>
        page
          .locator('.lower-canvas, .upper-canvas')
          .evaluateAll((nodes: HTMLCanvasElement[]) =>
            nodes.map((node) => [node.width, node.height]),
          ),
      )
      .toEqual([dimensions, dimensions])
    expect(await canvas.boundingBox()).toEqual(box)
    await page.keyboard.press('Control+z')
    expect((await png()).data.equals(original.data)).toBe(true)
  }
})

test('100% 至 200% 显示缩放下，指针拖动和中文混排 PNG 保持一致', async ({ browser, baseURL }) => {
  test.setTimeout(120_000)
  let reference: Buffer | undefined
  for (const deviceScaleFactor of [1, 1.25, 1.5, 2]) {
    await test.step(`显示缩放 ${deviceScaleFactor * 100}%`, async () => {
      const page = await browser.newPage({
        baseURL,
        viewport: { width: 1360, height: 840 },
        deviceScaleFactor,
      })
      try {
        await seed(page)
        expect(await page.evaluate(() => window.devicePixelRatio)).toBe(deviceScaleFactor)
        await button(page, '实际像素 (1)').click()
        await expect(field(page, '缩放比例')).toHaveText('100%')
        const box = await page.locator('.upper-canvas').boundingBox()
        if (!box) throw Error('画布不可见')
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        const moved = await dragAndVerify(page, x, y)
        const png = () => download(page, 320, 160, () => page.keyboard.press('Control+e'))
        await button(page, '添加文字 (T)').click()
        await page.mouse.click(x - 40, y - 30)
        await field(page, '文字内容').fill('中文 Pixel')
        await field(page, '文字内容').blur()
        const mixed = await png()
        expect(mixed.data.equals(moved.data)).toBe(false)
        if (reference) expect(mixed.data.equals(reference)).toBe(true)
        else reference = mixed.data
      } finally {
        await page.close()
      }
    })
  }
})
