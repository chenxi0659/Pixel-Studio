import { expect, test, type Page } from '@playwright/test'
import { enterEditor } from './enterEditor'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const textTool = (page: Page) => button(page, '添加文字 (T)')
const layers = (page: Page) => page.locator('[data-layer]')
const undo = (page: Page) => button(page, '撤销 (Ctrl+Z)')

async function centre(page: Page) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('画布不可见')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function selectMarker(page: Page) {
  await page.keyboard.press('n')
  const { x, y } = await centre(page)
  await page.mouse.click(x + 120, y - 80)
  await page.keyboard.press('v')
  await layers(page).getByText('序号 1', { exact: true }).click()
  await expect(layers(page)).toHaveAttribute('data-active', 'true')
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await button(page, '实际像素 (1)').click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
})

test('1D 重复点击文字工具或按 T 只进入模式，Esc 和 V 保留选择与历史', async ({ page }) => {
  await selectMarker(page)
  for (const cancel of ['Escape', 'v']) {
    if (cancel === 'Escape') {
      await textTool(page).click()
      await textTool(page).click()
    } else {
      await page.keyboard.press('t')
      await page.keyboard.press('t')
    }
    await expect(layers(page)).toHaveCount(1)
    await expect(textTool(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(layers(page)).toHaveAttribute('data-active', 'true')
    await page.keyboard.press(cancel)
    await expect(button(page, '选择 (V)')).toHaveAttribute('aria-pressed', 'true')
    await expect(layers(page)).toHaveAttribute('data-active', 'true')
  }
  await undo(page).click()
  await expect(layers(page)).toHaveCount(0)
  await expect(undo(page)).toBeDisabled()
})

test('1D 折叠时松手才建字，展开并全选，创建与连续输入各一步', async ({ page }) => {
  await button(page, '收起右侧面板').click()
  await expect(button(page, '展开右侧面板')).toBeVisible()
  await page.keyboard.press('t')
  const { x, y } = await centre(page)
  await page.mouse.move(x - 180, y - 76)
  await page.mouse.down()
  await expect(page.locator('.ps-status-info')).toContainText('0 个图层')
  await expect(undo(page)).toBeDisabled()
  await page.mouse.up()

  const input = page.getByLabel('文字内容')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('输入文字')
  await expect(button(page, '收起右侧面板')).toBeVisible()
  await expect(button(page, '选择 (V)')).toHaveAttribute('aria-pressed', 'true')
  await expect(layers(page)).toHaveCount(1)
  await expect(layers(page)).toHaveAttribute('data-active', 'true')
  await expect(page.getByLabel('位置 X')).toHaveValue('780')
  await expect(page.getByLabel('位置 Y')).toHaveValue('464')
  await page.keyboard.insertText('落点')
  await page.keyboard.type('Tv')
  await expect(input).toHaveValue('落点Tv')
  await undo(page).click()
  await expect(input).toHaveValue('输入文字')
  await undo(page).click()
  await expect(layers(page)).toHaveCount(0)
  await expect(undo(page)).toBeDisabled()
  await page.keyboard.press('Control+y')
  await expect(input).toHaveValue('输入文字')
  await page.keyboard.press('Control+y')
  await expect(input).toHaveValue('落点Tv')
})

test('1D 右键、拖出再返回和按住时取消均不建层，下一次点击仍可落字', async ({ page }) => {
  await page.keyboard.press('t')
  const { x, y } = await centre(page)
  await page.mouse.click(x, y, { button: 'right' })
  await page.mouse.down()
  await page.mouse.move(x + 90, y - 50, { steps: 4 })
  await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
  await expect(layers(page)).toHaveCount(0)
  await textTool(page).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(layers(page)).toHaveCount(0)
  await expect(undo(page)).toBeDisabled()
  await textTool(page).click()
  await page.mouse.click(x, y)
  await expect(layers(page)).toHaveCount(1)
  await expect(page.getByLabel('文字内容')).toBeFocused()
})

test('1D 失焦、捕获中断及按下后空格取消本次落点，双击重开折叠的文字面板', async ({ page }) => {
  const canvas = page.locator('.upper-canvas')
  await textTool(page).click()
  const { x, y } = await centre(page)
  await page.mouse.move(x, y)
  for (const event of ['blur', 'pointercancel', 'lostpointercapture', 'Space']) {
    await page.mouse.down()
    if (event === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    else if (event === 'Space') await page.keyboard.press('Space')
    else await canvas.dispatchEvent(event, { pointerId: 1, isPrimary: true })
    await page.mouse.up()
    await expect(textTool(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(undo(page)).toBeDisabled()
  }
  await canvas.click()
  const input = page.getByLabel('文字内容')
  await expect(input).toBeFocused()
  await input.fill('重新编辑')
  await button(page, '收起右侧面板').click()
  await expect(input).toHaveCount(0)
  await canvas.dblclick()
  await expect(input).toBeFocused()
  await page.keyboard.insertText('替换')
  await expect(input).toHaveValue('替换')
  await expect(layers(page)).toHaveCount(1)
})

test.describe('1D 分数 DPR', () => {
  test.use({ deviceScaleFactor: 1.25, viewport: { width: 1321, height: 861 } })

  test('折叠落字后立即输入首字母，不触发画笔等快捷键', async ({ page }) => {
    await button(page, '收起右侧面板').click()
    await page.keyboard.press('t')
    const { x, y } = await centre(page)
    await page.mouse.click(x, y)
    // Deliberately no focus wait between pointerup and the first keystroke.
    await page.keyboard.type('abc')
    await expect(page.getByLabel('文字内容')).toHaveValue('abc')
    await expect(layers(page)).toHaveCount(1)
  })

  test('缩放和两次平移后在已有对象上单击，按项目坐标创建并可撤回', async ({ page }) => {
    await selectMarker(page)
    // Fabric's existing marker hit coordinates can be fractional at non-integer DPR.
    // Undo must preserve that exact value, independent of the text placement math.
    const markerX = await page.getByLabel('位置 X').inputValue()
    const markerY = await page.getByLabel('位置 Y').inputValue()
    expect(Math.abs(Number(markerX) - 1080)).toBeLessThan(1)
    expect(Math.abs(Number(markerY) - 460)).toBeLessThan(1)
    await button(page, '缩小').click()
    await expect(page.getByLabel('缩放比例')).toHaveText('80%')
    await textTool(page).click()
    const { x, y } = await centre(page)
    await page.mouse.move(x, y)
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(x + 64, y + 40, { steps: 4 })
    await page.mouse.up({ button: 'middle' })
    await page.keyboard.down('Space')
    await page.mouse.down()
    await page.mouse.move(x + 32, y + 64, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.up('Space')
    await expect(layers(page)).toHaveCount(1)
    await expect(textTool(page)).toHaveAttribute('aria-pressed', 'true')

    // 画板中心 (960,540) 平移了 (32,64) CSS px，落点在已有序号内。
    await page.mouse.click(x + 136, y + 8)
    await expect(page.getByLabel('文字内容')).toBeFocused()
    await expect(layers(page)).toHaveCount(2)
    await expect(page.getByLabel('位置 X')).toHaveValue('1090')
    await expect(page.getByLabel('位置 Y')).toHaveValue('470')
    await undo(page).click()
    await expect(layers(page)).toHaveCount(1)
    await expect(layers(page)).toHaveAttribute('data-active', 'true')
    await expect(page.getByLabel('位置 X')).toHaveValue(markerX)
    await expect(page.getByLabel('位置 Y')).toHaveValue(markerY)
  })
})

test('1D 按住时打开帮助会中断落字，关闭后仍能单击创建', async ({ page }) => {
  await page.keyboard.press('t')
  const { x, y } = await centre(page)
  await page.mouse.move(x, y)
  for (const closeFirst of [false, true]) {
    await page.mouse.down()
    await page.keyboard.press('?')
    await expect(page.getByRole('dialog')).toBeVisible()
    if (!closeFirst) await page.mouse.up()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (closeFirst) await page.mouse.up()
    await expect(layers(page)).toHaveCount(0)
    await expect(undo(page)).toBeDisabled()
  }
  await page.mouse.click(x, y)
  await expect(page.getByLabel('文字内容')).toBeFocused()
})

test('1D 框选中按 T 不提交旧框选，退出后恢复框选', async ({ page }) => {
  await selectMarker(page)
  await page.keyboard.press('Escape')
  const { x, y } = await centre(page)
  const boxSelect = async () => {
    await page.mouse.move(x + 35, y - 150)
    await page.mouse.down()
    await page.mouse.move(x + 190, y + 5, { steps: 3 })
  }
  await boxSelect()
  await page.keyboard.press('t')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(layers(page)).toHaveAttribute('data-active', 'false')
  await boxSelect()
  await page.keyboard.press('t')
  await page.mouse.up()
  await expect(textTool(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(layers(page)).toHaveAttribute('data-active', 'false')
  await expect(page.locator('.upper-canvas')).toHaveCSS('cursor', 'text')
  await page.mouse.click(x, y)
  await expect(page.getByLabel('文字内容')).toBeFocused()
  await undo(page).click()
  await boxSelect()
  await page.mouse.up()
  await expect(layers(page)).toHaveAttribute('data-active', 'true')
})
