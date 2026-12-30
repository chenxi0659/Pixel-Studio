import { expect, test, type Page } from '@playwright/test'
import { enterEditor } from './enterEditor'

async function openEditor(page: Page) {
  await page.goto('/')
  await enterEditor(page)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
}

test('a hint leaves the adjacent tool clickable and closes on exit', async ({ page }) => {
  await openEditor(page)
  const select = page.getByRole('button', { name: '选择 (V)' })
  const pan = page.getByRole('button', { name: '平移 (H)' })
  await page.keyboard.press('h')
  await expect(pan).toHaveAttribute('aria-pressed', 'true')
  await pan.hover()
  const hint = page.getByRole('tooltip', { name: '平移 (H)' })
  await expect(hint).toBeVisible()

  // Playwright's locator.click() retries obscured targets. Check the first hit instead.
  const point = await select.evaluate((button) => {
    const { left, top, width, height } = button.getBoundingClientRect()
    const x = left + width / 2
    const y = top + height / 2
    return { x, y, hitsButton: button.contains(document.elementFromPoint(x, y)) }
  })
  const box = await page.locator('.ps-tooltip').boundingBox()
  expect(box && point.x >= box.x && point.x <= box.x + box.width).toBe(true)
  expect(box && point.y >= box.y && point.y <= box.y + box.height).toBe(true)
  expect(point.hitsButton).toBe(true)
  await page.mouse.move(point.x, point.y)
  await expect(hint).toHaveCount(0)
  await page.mouse.down()
  await page.mouse.up()
  await expect(select).toHaveAttribute('aria-pressed', 'true')
})

async function openWithClock(page: Page) {
  const start = new Date('2026-01-01T00:00:00Z')
  await page.clock.install({ time: start })
  await openEditor(page)
  await page.clock.pauseAt(new Date(start.getTime() + 60_000))
}

test('each hover waits and a quick pass leaves no pending hint', async ({ page }) => {
  await openWithClock(page)
  const hint = page.getByRole('tooltip')
  for (const name of ['选择 (V)', '平移 (H)']) {
    await page.getByRole('button', { name }).hover()
    await page.clock.runFor(349)
    await expect(hint).toHaveCount(0)
    await page.clock.runFor(1)
    await expect(hint).toHaveText(name)
  }
  await page.getByRole('button', { name: '选择 (V)' }).hover()
  // No clock advance: the previous hint must close on pointer leave itself.
  await expect(hint).toHaveCount(0)
  await page.clock.runFor(50)
  await expect(hint).toHaveCount(0)
  await page.mouse.move(400, 300)
  await page.clock.runFor(500)
  await expect(hint).toHaveCount(0)
})

test('keyboard focus reveals hints and menus still receive clicks', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('button', { name: '选择 (V)' }).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('tooltip')).toHaveText('平移 (H)')
  await page.getByRole('button', { name: '视图', exact: true }).click()
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.getByRole('menuitem', { name: /实际像素/ }).click()
  await expect(page.getByRole('button', { name: '缩放比例' })).toHaveText('100%')
})

test('Tab takes precedence over an earlier hover and pressing cancels a pending hint', async ({
  page,
}) => {
  await openWithClock(page)
  const hint = page.getByRole('tooltip')
  const select = page.getByRole('button', { name: '选择 (V)' })
  const pan = page.getByRole('button', { name: '平移 (H)' })
  await page.getByRole('button', { name: '收起右侧面板' }).focus()
  await pan.hover()
  await page.clock.runFor(80)
  await page.keyboard.press('Tab')
  await expect(select).toBeFocused()
  await expect(hint).toHaveText('选择 (V)')
  await page.clock.runFor(400)
  await expect(hint).toHaveText('选择 (V)')
  await expect(select).toHaveAttribute('aria-describedby', (await hint.getAttribute('id'))!)
  await page.keyboard.press('Escape')
  await expect(hint).toHaveCount(0)
  await expect(select).toBeFocused()
  await page.mouse.move(400, 300)
  await pan.hover()
  await page.mouse.down()
  await page.clock.runFor(400)
  await expect(hint).toHaveCount(0)
  await page.mouse.up()
  await expect(pan).toHaveAttribute('aria-pressed', 'true')
})

test('passing another button preserves a focus hint and Escape lasts until re-entry', async ({
  page,
}) => {
  await openWithClock(page)
  const hint = page.getByRole('tooltip')
  const pan = page.getByRole('button', { name: '平移 (H)' })
  await page.getByRole('button', { name: '选择 (V)' }).focus()
  await expect(hint).toHaveText('选择 (V)')
  await pan.hover()
  await page.clock.runFor(20)
  await page.mouse.move(400, 300)
  await expect(hint).toHaveText('选择 (V)')
  await pan.hover()
  await page.keyboard.press('Shift')
  await page.clock.runFor(350)
  await expect(hint).toHaveText('平移 (H)')
  await page.keyboard.press('Escape')
  await pan.hover({ position: { x: 8, y: 8 } })
  await page.clock.runFor(400)
  await expect(hint).toHaveCount(0)
})
