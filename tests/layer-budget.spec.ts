import { expect, test, type Page } from '@playwright/test'
import { defaultMarker, makeMarker } from '../src/marker'
import { packProject, prepareManifest, type ProjectSnapshot } from '../src/project/pack'
import { createTextLayer } from '../src/text'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const selected = (page: Page) => page.locator('[data-layer][data-active=true] .ps-name span')

async function nearlyFullProject() {
  // Hidden text fills the V1 manifest without laying out a huge name in the layer list.
  const hidden = createTextLayer(1, 100, 100)
  hidden.visible = false
  hidden.text.content = ''
  const layers = [
    hidden,
    makeMarker(defaultMarker, 1, { x: 200, y: 200 }),
    makeMarker(defaultMarker, 2, { x: 400, y: 200 }),
  ]
  const snapshot: ProjectSnapshot = {
    project: { version: 1, width: 960, height: 640, layers },
    files: [],
  }
  // Leave enough for the extra fields of a duplicate once marker 2 is removed.
  const remaining = 4 * 1024 * 1024 - 64 - prepareManifest(snapshot).byteLength
  hidden.text.content = '字'.repeat(Math.floor(remaining / 3))
  return Buffer.from(await packProject(snapshot))
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  const buffer = await nearlyFullProject()
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (await opening).setFiles({ name: '预算.pixproj', mimeType: 'application/zip', buffer })
  await expect(page.locator('[data-layer]')).toHaveCount(3)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
})

async function expectRefusal(page: Page) {
  const notice = page.locator('.notice')
  await expect(notice).toBeVisible()
  await expect(notice).toContainText('4 MiB')
  await expect(notice).toContainText(/\p{Script=Han}/u)
  await expect(page.locator('.ps-status-info')).toContainText('3 个图层')
  await expect(page.locator('header').getByText('未保存', { exact: true })).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
}

test('2A 超限复制保留选择与重做，重做删除腾出空间后可再次复制', async ({ page }) => {
  const rows = page.locator('[data-layer]')
  await rows.getByText('序号 2', { exact: true }).click()
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await rows.getByText('序号 1', { exact: true }).click()
  await expect(selected(page)).toHaveText(['序号 1'])
  await page.keyboard.press('Control+d')
  await expectRefusal(page)
  await expect(selected(page)).toHaveText(['序号 1'])
  await expect(button(page, '选择 (V)')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+y')
  await expect(rows).toHaveCount(2)
  await page.keyboard.press('Control+d')
  await expect(selected(page)).toHaveText(['序号 1 副本'])
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
})

test('2A 折叠时拒绝文字落点，工具、焦点和原选择不变', async ({ page }) => {
  await page.locator('[data-layer]').getByText('序号 1', { exact: true }).click()
  await button(page, '收起右侧面板').click()
  const text = button(page, '添加文字 (T)')
  await text.click()
  await expect(text).toBeFocused()
  await page.locator('.upper-canvas').click()
  await expectRefusal(page)
  await expect(text).toBeFocused()
  await expect(text).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '展开右侧面板')).toBeVisible()
  await expect(page.getByLabel('文字内容')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button(page, '展开右侧面板').click()
  await expect(selected(page)).toHaveText(['序号 1'])
})

test('2A 拒绝箭头、画笔和序号时清除拖动预览，保留绘制工具和下一编号', async ({ page }) => {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw Error('画布不可见')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const pixels = () =>
    page.locator('canvas.lower-canvas').evaluate(async (el: HTMLCanvasElement) => {
      // Fabric batches both the initial project render and preview cleanup into the next frame.
      await new Promise(requestAnimationFrame)
      return el.toDataURL()
    })
  for (const [key, name] of [
    ['a', '箭头'],
    ['b', '自由画笔'],
    ['n', '序号标记'],
  ]) {
    await page.keyboard.press(key)
    const tool = button(page, name)
    await expect(tool).toHaveAttribute('aria-pressed', 'true')
    const before = await pixels()
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 100, y + 50, { steps: 4 })
    await page.mouse.up()
    await expectRefusal(page)
    await expect(tool).toHaveAttribute('aria-pressed', 'true')
    await expect(selected(page)).toHaveCount(0)
    await expect.poll(async () => (await pixels()) === before).toBe(true)
    await page.locator('.notice').click()
    await expect(page.locator('.notice')).toHaveCount(0)
  }
  await expect(page.getByText('下一个编号 3', { exact: true })).toBeVisible()
})
