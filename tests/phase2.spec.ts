import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

function fixture(name: string) {
  const png = new PNG({ width: 240, height: 120 })
  png.data.fill(0)
  for (let p = 0; p < 240 * 120; p++) {
    png.data[p * 4 + (p % 240 < 120 ? 0 : 2)] = 255
    png.data[p * 4 + 3] = 255
  }
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(png) }
}

async function openImages(page: Page, ...names: string[]) {
  await page.goto('/')
  await enterEditor(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await chooser).setFiles(names.map(fixture))
  await expect(page.locator('[data-layer]')).toHaveCount(names.length)
  await expect(page.locator('.operation')).toHaveCount(0)
}

async function actualPixels(page: Page) {
  await expect(page.locator('.operation')).toHaveCount(0)
  await page.getByRole('button', { name: '实际像素 (1)' }).click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
}

async function canvasCentre(page: Page) {
  const box = await page.locator('.upper-canvas').boundingBox()
  if (!box) throw new Error('upper canvas is not visible')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function exportPixels(page: Page) {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  const png = PNG.sync.read(await readFile(await (await next).path()))
  return (x: number, y: number) => {
    const offset = ((540 + y) * png.width + 960 + x) * 4
    return [...png.data.subarray(offset, offset + 4)]
  }
}

test('group selection, internal copy/paste, lock protection and external paste', async ({
  page,
}) => {
  await openImages(page, 'left.png', 'right.png')
  const rows = page.locator('[data-layer]')
  const active = page.locator('[data-layer][data-active=true]')
  await page.getByText('left.png', { exact: true }).click({ modifiers: ['Control'] })
  await expect(active).toHaveCount(2)
  await page.keyboard.press('Control+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await page.getByText('right.png', { exact: true }).click()
  await expect(active).toHaveCount(2)
  // Only DataTransfer objects are used, never the machine clipboard.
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
  await expect(rows).toHaveCount(4)
  await expect(active).toHaveCount(2)
  await expect(page.getByLabel('组合成员')).toHaveCount(4)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
  await page.keyboard.press('Control+Shift+g')
  await expect(page.getByLabel('组合成员')).toHaveCount(0)
  const row = rows.filter({ hasText: 'left.png' })
  await row.getByText('left.png').click()
  await row.getByLabel('锁定图层').click()
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(2)
  await send('cut')
  await expect(rows).toHaveCount(2)
  await page.keyboard.press('Control+a')
  await expect(active).toHaveCount(1)
  await expect(active).toContainText('right.png')
  await clipboard.evaluate(
    (data, bytes) =>
      data.items.add(new File([new Uint8Array(bytes)], 'external.png', { type: 'image/png' })) !==
      null,
    Array.from(fixture('external.png').buffer),
  )
  expect(await send('paste')).toBe(true)
  await clipboard.dispose()
  await expect(rows).toHaveCount(3)
  await expect(active).toContainText('external.png')
})

test('rotated crop and circular mask change exported pixels and undo independently', async ({
  page,
}) => {
  await openImages(page, 'halves.png')
  await page.getByRole('button', { name: '锁定宽高比' }).click()
  const width = page.getByLabel('图片宽度')
  await width.fill('320')
  await width.press('Enter')
  await expect(page.getByLabel('图片高度')).toHaveValue('120')
  const angle = page.getByLabel('旋转角度')
  await angle.fill('90')
  await angle.press('Enter')
  await page.keyboard.press('c')
  await page.getByRole('button', { name: '1:1', exact: true }).click()
  await page.getByText('应用裁剪').click()
  await expect(page.getByLabel('图片宽度')).toHaveValue('120')
  await page.getByText('形状蒙版', { exact: true }).click()
  await page.getByRole('button', { name: '圆形', exact: true }).click()
  const red = [255, 0, 0, 255],
    blue = [0, 0, 255, 255],
    empty = [0, 0, 0, 0]
  const masked = await exportPixels(page)
  expect(masked(0, -35)).toEqual(red)
  expect(masked(0, 35)).toEqual(blue)
  expect(masked(50, 50)).toEqual(empty)
  await page.keyboard.press('Control+z')
  const square = await exportPixels(page)
  expect(square(50, 50)).toEqual(blue)
  expect(square(0, -90)).toEqual(empty)
  await page.keyboard.press('Control+z')
  const original = await exportPixels(page)
  expect(original(0, -145)).toEqual(red)
  expect(original(0, 145)).toEqual(blue)
  await page.keyboard.press('Control+y')
  await page.keyboard.press('Control+y')
  const again = await exportPixels(page)
  expect(again(50, 50)).toEqual(empty)
  expect(again(0, 35)).toEqual(blue)
})

test('mask content drag and removal preserve the frame and undo in one step', async ({ page }) => {
  await openImages(page, 'mask.png')
  await actualPixels(page)
  await page.getByText('形状蒙版', { exact: true }).click()
  await expect(page.getByLabel('内部水平偏移')).toHaveCount(0)
  await page.getByRole('button', { name: '矩形', exact: true }).click()
  const b = (await page.locator('.upper-canvas').boundingBox())!
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  await page.keyboard.down('Control')
  await page.keyboard.down('Alt')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.keyboard.up('Control')
  await expect(page.getByLabel('内部水平偏移')).toHaveValue('25')
  const moved = await exportPixels(page)
  expect(moved(30, 0)).toEqual([255, 0, 0, 255])
  expect(moved(-90, 0)[3]).toBe(0)
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('内部水平偏移')).toHaveValue('0')
  await page.keyboard.press('Control+y')
  await page.getByText('移除蒙版并重置内容').click()
  const restored = await exportPixels(page)
  expect(restored(30, 0)).toEqual([0, 0, 255, 255])
  expect(restored(-90, 0)[3]).toBe(255)
})
test('pointer crop on a horizontally flipped image and full-frame restore', async ({ page }) => {
  await openImages(page, 'flip.png')
  await actualPixels(page)
  await page.getByLabel('水平翻转').click()
  const b = (await page.locator('.upper-canvas').boundingBox())!
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  await page.keyboard.press('c')
  await expect(page.getByText('应用裁剪')).toBeVisible()
  await page.mouse.move(x - 100, y - 40)
  await page.mouse.down()
  await page.mouse.move(x - 20, y + 40, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('图片宽度')).toHaveValue('80')
  const crop = await exportPixels(page)
  expect(crop(-50, 0)).toEqual([0, 0, 255, 255])
  expect(crop(40, 0)[3]).toBe(0)
  await page.getByLabel('恢复原图框').click()
  await expect(page.getByLabel('图片宽度')).toHaveValue('240')
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
})
test('snaps to the artboard center, allows temporary bypass and drags layers', async ({ page }) => {
  await openImages(page, 'snap.png')
  await actualPixels(page)
  const b = (await page.locator('.upper-canvas').boundingBox())!
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  const drag = async (dx: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 5 })
    await page.mouse.up()
  }
  await drag(3)
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await page.keyboard.down('Alt')
  await drag(3)
  await page.keyboard.up('Alt')
  await expect(page.getByLabel('位置 X')).toHaveValue('963')
  await page.keyboard.press('Control+d')
  const rows = page.locator('[data-layer]')
  const target = (await rows.last().boundingBox())!
  const handle = (await rows.first().getByLabel('拖动排序').boundingBox())!
  await page.mouse.move(handle.x + 5, handle.y + 5)
  await page.mouse.down()
  await page.mouse.move(target.x + 65, target.y + target.height - 5, { steps: 8 })
  await page.mouse.up()
  await expect(rows.last()).toContainText('副本')
  await page.keyboard.press('Control+z')
  await expect(rows.first()).toContainText('副本')
})

test('keyboard 1 fires immediately when the import operation leaves the DOM', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  const zoom = page.getByLabel('缩放比例')
  const fit = (await zoom.textContent())!
  expect(fit).not.toBe('100%')
  // 在 .operation 被移除的同一次 MutationObserver 回调里同步按键，复现旧闭包 busy 吞键的窗口。
  await page.evaluate(() => {
    const state = { seen: false, fired: false }
    ;(window as typeof window & { __zoomRace?: typeof state }).__zoomRace = state
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (
            node instanceof Element &&
            (node.matches('.operation') || node.querySelector('.operation'))
          )
            state.seen = true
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
  await (await chooser).setFiles(fixture('zoom.png'))
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  const race = await page.evaluate(
    () => (window as typeof window & { __zoomRace?: { seen: boolean; fired: boolean } }).__zoomRace,
  )
  expect(race).toEqual({ seen: true, fired: true })
  await expect(zoom).toHaveText('100%')
  await page.keyboard.press('0')
  await expect(zoom).toHaveText(fit)
  await page.keyboard.press('1')
  await expect(zoom).toHaveText('100%')
})

test('Ctrl+Alt without a mask falls through to Ctrl selection instead of swallowing the click', async ({
  page,
}) => {
  await openImages(page, 'halves.png')
  await actualPixels(page)
  const active = page.locator('[data-layer][data-active=true]')
  const centre = await canvasCentre(page)
  await expect(active).toHaveCount(1)

  // 无蒙版时内移监听必须让 engine.choose 收到同一次 Ctrl 点击并切换选择。
  await page.keyboard.down('Control')
  await page.keyboard.down('Alt')
  await page.mouse.click(centre.x, centre.y)
  await page.keyboard.up('Alt')
  await page.keyboard.up('Control')
  await expect(active).toHaveCount(0)

  await page.keyboard.down('Control')
  await page.mouse.click(centre.x, centre.y)
  await page.keyboard.up('Control')
  await expect(active).toHaveCount(1)
})

test('an in-flight export makes the editor inert and ignores pointer/keyboard edits', async ({
  page,
}) => {
  await openImages(page, 'halves.png')
  const rows = page.locator('[data-layer]')
  const undo = page.locator('header').getByLabel('撤销 (Ctrl+Z)')
  await expect(undo).toBeEnabled()
  const box = await undo.boundingBox()
  if (!box) throw new Error('undo button is not visible')

  // 仅把导出流程里 30 ms 的等待放大，保证点击确实落在 busy 窗口内。
  await page.evaluate(() => {
    const real = window.setTimeout.bind(window)
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
      real(fn, ms === 30 ? 400 : ms, ...args)) as typeof window.setTimeout
  })
  const download = page.waitForEvent('download')
  await exportBoard(page)
  await expect(page.locator('.operation')).toBeVisible()
  await expect(page.locator('.ps-shell')).toHaveAttribute('inert', '')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('Control+z')
  await expect(page.locator('.operation')).toHaveCount(0)
  await download
  await expect(rows).toHaveCount(1)
  await expect(page.getByText('已发起 PNG 下载，请确认文件已保存。')).toBeVisible()

  await undo.click()
  await expect(rows).toHaveCount(0)
})

test('edit menu items in the portal are disabled while a drop import is busy', async ({ page }) => {
  await openImages(page, 'zoom.png')
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  const undo = page.getByRole('menuitem', { name: /撤销/ })
  const redo = page.getByRole('menuitem', { name: /重做/ })
  const duplicate = page.getByRole('menuitem', { name: /复制图层/ })
  const remove = page.getByRole('menuitem', { name: /删除图层/ })
  await expect(undo).toBeEnabled()
  await expect(duplicate).toBeEnabled()

  // Drop import is dispatched while the portal menu is already open; slow Blob decoding
  // so the edit items can be inspected during the busy window.
  await page.evaluate(async (b64) => {
    const original = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = async function () {
      await new Promise((resolve) => setTimeout(resolve, 800))
      return original.call(this)
    }
    const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0))
    const data = new DataTransfer()
    data.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }))
    window.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    )
  }, fixture('dropped.png').buffer.toString('base64'))

  await expect(page.locator('.operation')).toBeVisible()
  await expect(page.locator('.ps-shell')).toHaveAttribute('inert', '')
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()
  await expect(duplicate).toBeDisabled()
  await expect(remove).toBeDisabled()
  await undo.evaluate((element) => (element as HTMLElement).click())

  await expect(page.locator('.operation')).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(2)
})
