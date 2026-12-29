import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tools = (page: Page) => page.getByRole('group', { name: '绘制类型' })
const kinds = ['箭头', '直线', '矩形', '椭圆', '自由画笔', '荧光笔', '序号标记']

async function openEditor(page: Page) {
  await page.goto('/')
  // Fabric mounts before the startup draft check releases keyboard shortcuts.
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
}

async function active(page: Page, kind: string) {
  await expect(button(page, '绘制标注 (A)')).toHaveAttribute('aria-pressed', 'true')
  await expect(tools(page).getByRole('button', { pressed: true })).toHaveAccessibleName(kind)
  await expect(tools(page).getByRole('button')).toHaveCount(7)
}

test('1E 单一绘制入口：窄栏可切换七类，退出恢复折叠，不建层或历史', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await openEditor(page)
  const rail = page.getByLabel('工具栏', { exact: true })
  await expect(rail.getByRole('button', { name: /画笔|荧光笔|序号/ })).toHaveCount(0)
  const split = page.getByRole('separator', { name: '调整面板宽度' })
  for (const width of ['278', '268', '260']) {
    await split.press('ArrowRight')
    await expect(split).toHaveAttribute('aria-valuenow', width)
  }
  await button(page, '收起右侧面板').click()
  await rail.getByRole('button', { name: '绘制标注 (A)', exact: true }).click()
  for (const kind of [...kinds, '矩形']) {
    const choice = tools(page).getByRole('button', { name: kind, exact: true })
    await expect(choice).toBeInViewport({ ratio: 1 })
    await choice.click()
    await active(page, kind)
    expect(await tools(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, '展开右侧面板')).toBeVisible()
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})

test('1E 窄栏快捷键和面板共用类型，保留笔迹和编号，属性编辑不换类型', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await openEditor(page)
  const canvas = page.locator('.upper-canvas')
  for (const [key, kind] of [
    ['j', '荧光笔'],
    ['a', '箭头'],
    ['b', '自由画笔'],
    ['n', '序号标记'],
  ]) {
    await page.keyboard.press(key)
    await active(page, kind)
  }
  await canvas.click()
  await expect(page.getByText('下一个编号 2', { exact: true })).toBeVisible()
  const diameter = page.getByLabel('标记直径', { exact: true })
  await diameter.fill('73')
  await diameter.press('Enter')
  await page.getByLabel('标记底色').fill('#235690')
  await button(page, '自由画笔').click()
  await canvas.click({ position: { x: 155, y: 165 } })
  await active(page, '自由画笔')
  await button(page, '序号标记').click()
  await canvas.click({ position: { x: 230, y: 200 } })
  await active(page, '序号标记')
  await page.keyboard.press('v')
  const rows = page.locator('[data-layer]')
  await expect(rows).toHaveCount(3)
  await rows.getByText('序号 2', { exact: true }).click()
  await expect(page.getByLabel('编号', { exact: true })).toHaveValue('2')
  await expect(diameter).toHaveValue('73')
  await expect(page.getByLabel('标记底色')).toHaveValue('#235690')
  await expect(tools(page)).toHaveCount(0)
  await rows.nth(1).locator('.ps-name').click()
  await expect(page.getByLabel('线宽', { exact: true })).toBeVisible()
  await expect(tools(page)).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
  await page.keyboard.press('Control+y')
  await expect(rows.getByText('序号 2', { exact: true })).toBeVisible()
})

test('1E 输入控件不抢快捷键，画笔与序号往返保留各自参数', async ({ page }) => {
  await openEditor(page)
  await button(page, '收起右侧面板').click()
  await page.keyboard.press('b')
  await active(page, '自由画笔')
  const width = page.getByLabel('线宽', { exact: true })
  await width.fill('13')
  await width.press('n')
  await active(page, '自由画笔')
  await width.press('Enter')
  await button(page, '序号标记').click()
  const diameter = page.getByLabel('标记直径', { exact: true })
  await diameter.fill('83')
  await diameter.press('Enter')
  await button(page, '自由画笔').click()
  await expect(width).toHaveValue('13')
  await page.keyboard.press('n')
  await expect(diameter).toHaveValue('83')
  await page.keyboard.press('v')
  await expect(button(page, '展开右侧面板')).toBeVisible()
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})

test('1E 从统一入口重新进入时保留两种笔的颜色和线宽', async ({ page }) => {
  await openEditor(page)
  const rail = button(page, '绘制标注 (A)')
  const color = page.getByLabel('标注颜色', { exact: true })
  const width = page.getByLabel('线宽', { exact: true })
  const settings = [
    ['自由画笔', '#234567', '13'],
    ['荧光笔', '#18bc97', '35'],
  ]
  await rail.click()
  for (const [kind, hex, pixels] of settings) {
    await button(page, kind).click()
    await color.fill(hex)
    await width.fill(pixels)
    await width.press('Enter')
  }
  for (const [kind, hex, pixels] of settings) {
    await button(page, '退出绘制').click()
    await rail.click()
    await active(page, '箭头')
    await button(page, kind).click()
    await expect(width).toHaveValue(pixels)
    await expect(color).toHaveValue(hex)
  }
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})

test('1E 框选过程中切换绘制快捷键，松手不误选且下一笔正常提交', async ({ page }) => {
  await openEditor(page)
  await button(page, '实际像素 (1)').click()
  const canvas = page.locator('.upper-canvas')
  await page.keyboard.press('n')
  await canvas.click()
  const bounds = await canvas.boundingBox()
  if (!bounds) throw Error('画布不可见')
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  for (const [key, kind] of [
    ['a', '箭头'],
    ['n', '序号标记'],
    ['j', '荧光笔'],
    ['b', '自由画笔'],
  ]) {
    await page.keyboard.press('v')
    await page.mouse.move(x - 80, y - 80)
    await page.mouse.down()
    await page.mouse.move(x + 80, y + 80, { steps: 3 })
    await page.keyboard.press(key)
    await page.mouse.up()
    await active(page, kind)
    await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(0)
    await expect(canvas).toHaveCSS('cursor', 'crosshair')
  }
  await page.mouse.click(x + 120, y)
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(page.locator('[data-layer]').first()).toContainText('自由画笔 1')
})
