import { expect, test, type Page } from '@playwright/test'
import { defaultMarker, makeMarker } from '../src/marker'
import { openAtLimit } from './budget-project'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const positions = [360, 600]

function pixels(page: Page) {
  return page.locator('canvas.lower-canvas').evaluate(async (canvas: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame)
    return canvas.toDataURL()
  })
}

for (const multiple of [false, true]) {
  test(`2B ${multiple ? '多选' : '单选'}拖动超限后恢复预览、选择和原位置命中`, async ({ page }) => {
    const layers = positions.map((x, i) => makeMarker(defaultMarker, i + 1, { x, y: 320 }))
    await openAtLimit(page, { project: { version: 1, width: 960, height: 640, layers }, files: [] })
    await button(page, '实际像素 (1)').click()
    await button(page, '缩小').click()
    await expect(page.getByLabel('缩放比例')).toHaveText('80%')

    const box = await page.locator('.upper-canvas').boundingBox()
    if (!box) throw Error('画布不可见')
    const xs = positions.map((x) => Math.round(box.x + box.width / 2 + (x - 480) * 0.8))
    const y = Math.round(box.y + box.height / 2)
    const selected = page.locator('[data-layer][data-active=true] .ps-name span')
    const names = multiple ? ['序号 2', '序号 1'] : ['序号 1']
    if (multiple) await page.keyboard.press('Control+a')
    else await page.mouse.click(xs[0], y)
    await expect(selected).toHaveText(names)
    const before = await pixels(page)

    // 81 CSS px at 80% adds 101.25 project pixels, growing each moved marker's Y field.
    const end = y + 81
    await page.mouse.move(xs[0], y)
    await page.mouse.down()
    await page.mouse.move(xs[0], end, { steps: 5 })
    await expect.poll(async () => (await pixels(page)) !== before).toBe(true)
    await page.mouse.up()

    await expect(page.locator('.notice')).toContainText('清单条目大小')
    await expect(selected).toHaveText(names)
    await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
    await expect(page.locator('header').getByText('未保存', { exact: true })).toHaveCount(0)
    await expect.poll(async () => (await pixels(page)) === before).toBe(true)

    // The rejected destination must be empty, and each original marker must be hittable.
    await page.mouse.click(xs[0], end)
    await expect(selected).toHaveCount(0)
    for (let i = 0; i < names.length; i++) {
      await page.mouse.click(xs[i], y)
      await expect(selected).toHaveText([`序号 ${i + 1}`])
      await expect(page.getByLabel('位置 X')).toHaveValue(String(positions[i]))
      await expect(page.getByLabel('位置 Y')).toHaveValue('320')
      await expect(page.getByLabel('标记直径')).toHaveValue('64')
    }
  })
}
