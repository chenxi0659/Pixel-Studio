import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard, settings } from './png-helpers'

// A ramp, a hard edge, and an alternating pattern distinguish each treatment.
function source(x: number, y: number) {
  return [128 + x, y < 0 ? 0 : 255, (x & 1) * 255, 255]
}
const solid = [17, 17, 17, 255]
const formats = ['PNG', 'JPEG', 'WebP'] as const
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function setup(page: Page) {
  const png = new PNG({ width: 256, height: 128 })
  for (let y = -64; y < 64; y++) {
    for (let x = -128; x < 128; x++) {
      png.data.set(source(x, y), ((y + 64) * 256 + x + 128) * 4)
    }
  }
  await page.goto('/')
  await enterEditor(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (
    await chooser
  ).setFiles({
    name: 'detail.png',
    mimeType: 'image/png',
    buffer: PNG.sync.write(png),
  })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  await button(page, '实际像素 (1)').click()
  await expect(page.getByLabel('缩放比例')).toHaveText('100%')
}

async function draw(page: Page, x1: number, y1: number, x2: number, y2: number) {
  const b = await page.locator('.upper-canvas').boundingBox()
  if (!b) throw Error('Missing interactive canvas')
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  await page.mouse.move(x + x1, y + y1)
  await page.mouse.down()
  await page.mouse.move(x + x2, y + y2, { steps: 12 })
  await page.mouse.up()
}

async function pixels(page: Page) {
  const download = page.waitForEvent('download')
  await exportBoard(page)
  const png = PNG.sync.read(await readFile(await (await download).path()))
  await expect(page.locator('.operation')).toHaveCount(0)
  expect([png.width, png.height]).toEqual([1920, 1080])
  return (x: number, y: number) => {
    const offset = ((y + 540) * png.width + x + 960) * 4
    return Array.from(png.data.subarray(offset, offset + 4))
  }
}

test('solid rectangle conceals every interior pixel and deletes without deleting the image', async ({
  page,
}) => {
  await setup(page)
  await page.keyboard.press('r')
  await expect(button(page, '纯色遮挡')).toBeVisible()
  await draw(page, -50, -30, 60, 30)
  const hidden = await pixels(page)
  // Leave a small margin for fractional pointer positions at the boundary.
  const interior = new Set<string>()
  for (let y = -28; y < 28; y++) for (let x = -48; x < 58; x++) interior.add(hidden(x, y).join(','))
  expect([...interior]).toEqual([solid.join(',')])
  expect(hidden(68, 0)).toEqual(source(68, 0))
  await page.keyboard.press('Delete')
  expect((await pixels(page))(0, 0)).toEqual(source(0, 0))
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(0, 0)).toEqual(solid)
  await expect(button(page, '完成')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await expect(page.locator('[data-layer] img')).toHaveCount(0)
  await expect(page.getByLabel('已打码')).toBeVisible()
  await page.keyboard.press('c')
  await expect(button(page, '应用裁剪')).toBeVisible()
  // Sample away from the thirds grid in the full-source crop preview.
  await expect
    .poll(() =>
      page.locator('canvas.lower-canvas').evaluate((canvas: HTMLCanvasElement) => {
        const ctx = canvas.getContext('2d')!
        return Array.from(
          ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data,
        )
      }),
    )
    .toEqual(solid)
})

test('existing redaction switches between mosaic and blur, preserving pixels outside its region', async ({
  page,
}) => {
  await setup(page)
  await button(page, '打码 (R)').click()
  await button(page, '马赛克').click()
  await draw(page, -90, -40, 90, 40)
  const mosaic = await pixels(page)
  const ramp = Array.from({ length: 128 }, (_, i) => mosaic(i - 64, 10)[0])
  expect(new Set(ramp).size).toBeLessThan(16)
  expect(new Set(ramp).size).toBeGreaterThan(1)
  expect(mosaic(105, 0)).toEqual(source(105, 0))
  await button(page, '模糊').click()
  const blur = await pixels(page)
  expect(blur(0, -1)[1]).toBeGreaterThan(0)
  expect(blur(0, 0)[1]).toBeLessThan(255)
  expect(blur(105, 0)).toEqual(source(105, 0))
  await page.keyboard.press('Control+z')
  const previous = await pixels(page)
  expect(Array.from({ length: 128 }, (_, i) => previous(i - 64, 10)[0])).toEqual(ramp)
})

test('a brush stroke is one undo transaction and stays attached to source pixels after transforms', async ({
  page,
}) => {
  await setup(page)
  await page.keyboard.press('c')
  await button(page, '1:1').click()
  await button(page, '应用裁剪').click()
  await button(page, '水平翻转').click()
  const angle = page.getByLabel('旋转角度')
  await angle.fill('90')
  await angle.press('Enter')
  await page.keyboard.press('r')
  await button(page, '画笔').click()
  await draw(page, -28, -32, 28, -32)
  const painted = await pixels(page)
  expect(painted(20, -32)).toEqual(solid)
  expect(painted(-20, -32)).toEqual(solid)
  expect(painted(0, 32)).not.toEqual(solid)
  await page.keyboard.press('Control+z')
  const clean = await pixels(page)
  expect(clean(20, -32)).not.toEqual(solid)
  expect(clean(-20, -32)).not.toEqual(solid)
  await page.keyboard.press('Control+y')
  await page.keyboard.press('r')
  await button(page, '恢复原图框').click()
  await button(page, '水平翻转').click()
  await angle.fill('0')
  await angle.press('Enter')
  const restored = await pixels(page)
  expect(restored(32, 20)).toEqual(solid)
  expect(restored(32, -20)).toEqual(solid)
  expect(restored(-32, 0)).toEqual(source(-32, 0))
  expect(restored(110, 0)).toEqual(source(110, 0))
})

test('2E 松手即新增；画布拖动和缩放各一步，取消不改像素或重做', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('r')
  await draw(page, -60, -20, -20, 20)
  const row = page.locator('[data-redaction]')
  await expect(row).toHaveCount(1)
  await page.keyboard.press('v')
  await draw(page, -40, 0, 10, 0)
  await expect(row).toHaveAttribute('data-active', 'true')
  const moved = await pixels(page)
  expect(moved(-40, 0)).toEqual(source(-40, 0))
  expect(moved(10, 0)).toEqual(solid)
  expect(moved(45, 25)).toEqual(source(45, 25))
  await draw(page, 30, 20, 62, 36)
  expect((await pixels(page))(45, 25)).toEqual(solid)
  await page.keyboard.press('Control+z')
  const box = (await page.locator('.upper-canvas').boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x + 10, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y, { steps: 6 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(row).toHaveAttribute('data-active', 'true')
  const cancelled = await pixels(page)
  for (const [u, v] of [
    [10, 0],
    [45, 25],
    [90, 0],
  ])
    expect(cancelled(u, v)).toEqual(moved(u, v))
  await page.keyboard.press('Control+y')
  expect((await pixels(page))(45, 25)).toEqual(solid)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(-40, 0)).toEqual(solid)
  await page.keyboard.press('Control+z')
  await expect(row).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(1)
})

test('2F 收起打码层后继续绘制和画布重新选中会显示对应子层', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('r')
  await draw(page, -80, -20, -40, 20)
  const fold = page.locator('[data-layer] button[aria-expanded]')
  const rows = page.locator('[data-redaction]')
  const first = await rows.getAttribute('data-redaction')
  await fold.click()
  await expect(rows).toHaveCount(0)
  await expect(button(page, '纯色遮挡')).toBeVisible()
  await draw(page, 40, -20, 80, 20)
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Escape')
  await fold.click()
  await expect(rows).toHaveCount(0)
  const at = await pixels(page)
  expect(at(-60, 0)).toEqual(solid)
  expect(at(60, 0)).toEqual(solid)
  await draw(page, -60, 0, -60, 0)
  await expect(page.locator('[data-redaction][data-active=true]')).toHaveAttribute(
    'data-redaction',
    first!,
  )
  await fold.click()
  await expect(page.locator('[data-layer]')).toHaveAttribute('data-contains', 'true')
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
  await expect(rows.last()).toHaveAttribute('data-active', 'true')
})

async function checkGestureExportGuard(page: Page) {
  for (const format of formats) {
    const trigger = button(page, `导出 ${format}`)
    await expect(trigger).toBeDisabled()
    await trigger.evaluate((el: HTMLButtonElement) => el.click())
  }
  await page.keyboard.press('Control+e')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('2E 绘制中副指针退出不解除导出保护，未失焦的笔宽直接用于绘制和首次拖动', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('r')
  await button(page, '画笔').click()
  const width = page.getByLabel('画笔大小', { exact: true })
  await width.fill('80')
  const canvas = page.locator('.upper-canvas')
  const box = (await canvas.boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  let downloads = 0
  page.on('download', () => downloads++)
  await page.mouse.move(x - 50, y)
  await page.mouse.down()
  await canvas.evaluate((el) => {
    for (const type of ['pointercancel', 'lostpointercapture']) {
      el.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: 1234 }),
      )
    }
  })
  await checkGestureExportGuard(page)
  await page.mouse.up()
  await expect(button(page, '导出 PNG')).toBeEnabled()
  await expect(page.locator('[data-redaction]')).toHaveCount(1)
  await page.locator('[data-redaction] .ps-name').click()
  await expect(width).toHaveValue('80')
  expect((await pixels(page))(-50, 32)).toEqual(solid)
  expect(downloads).toBe(1)
  await width.fill('16')
  await draw(page, -50, 0, 50, 0)
  await expect(width).toHaveValue('16')
  const moved = await pixels(page)
  expect(moved(-50, 0)).toEqual(source(-50, 0))
  expect(moved(50, 0)).toEqual(solid)
  expect(moved(50, 32)).toEqual(source(50, 32))
  await page.keyboard.press('Control+z')
  await expect(width).toHaveValue('16')
  expect((await pixels(page))(-50, 0)).toEqual(solid)
  await page.keyboard.press('Control+z')
  await expect(width).toHaveValue('80')
})

test('2E 拖动遮挡时拦截导出和删除，松手后只导出最终位置', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('r')
  await draw(page, -80, -20, -40, 20)
  await page.keyboard.press('Escape')
  const box = (await page.locator('.upper-canvas').boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x - 60, y)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 4 })
  let downloads = 0
  page.on('download', () => downloads++)
  await checkGestureExportGuard(page)
  await page.keyboard.press('Delete')
  await page.mouse.up()
  await expect(page.locator('[data-redaction]')).toHaveCount(1)
  await expect(page.locator('.operation')).toHaveCount(0)
  const at = await pixels(page)
  expect(downloads).toBe(1)
  expect(at(0, 0)).toEqual(solid)
  expect(at(-60, 0)).toEqual(source(-60, 0))
})

test('2E 旋转翻转后移动画笔点并用角柄等比缩放，修改强度可撤销', async ({ page }) => {
  await setup(page)
  await button(page, '水平翻转').click()
  const angle = page.getByLabel('旋转角度')
  await angle.fill('90')
  await angle.press('Enter')
  await page.keyboard.press('r')
  await button(page, '画笔').click()
  await draw(page, 0, -32, 0, -32)
  await page.keyboard.press('Escape')
  await draw(page, 0, -32, 0, 16)
  await expect(page.getByLabel('画笔大小', { exact: true })).toHaveValue('40')
  const moved = await pixels(page)
  expect(moved(0, -32)).not.toEqual(solid)
  expect(moved(0, 16)).toEqual(solid)
  expect(moved(30, 46)).not.toEqual(solid)
  await draw(page, 20, 36, 40, 56)
  await expect(page.getByLabel('画笔大小', { exact: true })).toHaveValue('60')
  expect((await pixels(page))(30, 46)).toEqual(solid)
  await button(page, '模糊').click()
  const radius = page.getByLabel('模糊半径', { exact: true })
  await radius.fill('32')
  await radius.press('Enter')
  await expect(radius).toHaveValue('32')
  await page.keyboard.press('Control+z')
  await expect(radius).toHaveValue('16')
  await page.keyboard.press('Control+z')
  expect((await pixels(page))(30, 46)).toEqual(solid)
})

test('2E 子层与来源锁定阻止误删，隐藏时阻止快捷导出、三种格式与复制', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('r')
  await draw(page, -20, -20, 20, 20)
  const row = page.locator('[data-redaction]')
  await row.locator('.ps-name').click()
  await button(page, '锁定打码层').click()
  await expect(button(page, '模糊')).toBeDisabled()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Shift+ArrowRight')
  await button(page, '返回来源').click()
  await expect(button(page, '删除图层 (Delete)')).toBeDisabled()
  await page.keyboard.press('Delete')
  await expect(row).toHaveCount(1)
  await button(page, '解锁打码层').click()
  await button(page, '锁定图层').click()
  await row.locator('.ps-name').click()
  await expect(button(page, '隐藏打码层')).toBeDisabled()
  await page.keyboard.press('Delete')
  await expect(row).toHaveCount(1)
  await button(page, '解锁图层').click()
  await button(page, '隐藏打码层').click()
  await expect(button(page, '模糊')).toBeDisabled()
  let downloads = 0
  page.on('download', () => downloads++)
  await page.keyboard.press('Control+e')
  await expect(page.locator('.notice')).toContainText('隐藏的打码层')
  const expectBlocked = async () => {
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('隐藏的打码层')
    await expect(button(page, '确认导出')).toBeDisabled()
    await expect(button(page, '复制为 PNG')).toBeDisabled()
  }
  for (const format of formats) {
    await settings(page, format)
    await expect(button(page, format)).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, '选中对象')).toBeDisabled()
    await expectBlocked()
    await button(page, '取消').click()
  }
  await button(page, '返回来源').click()
  await settings(page)
  for (const choice of [...formats, '指定区域', '选中对象']) {
    await button(page, choice).click()
    await expectBlocked()
    await expect(page.locator('canvas[aria-label="画板合成预览"]')).toHaveCount(0)
  }
  await button(page, '取消').click()
  expect(downloads).toBe(0)
  await button(page, '显示打码层').click()
  expect((await pixels(page))(-15, 0)).toEqual(solid)
})

test('overlapping effects cannot leak source pixels beneath a solid cover', async ({ page }) => {
  await page.route('**/privacy-renderer', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Privacy renderer</title>',
    }),
  )
  await page.goto('/privacy-renderer')
  const outputs = await page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor, importLayer, renderPng } = (await import(
      path
    )) as typeof import('./renderer')
    const results = []
    for (const color of ['#ffffff', '#00ff00']) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#880000'
      ctx.fillRect(0, 0, 128, 128)
      ctx.fillStyle = color
      ctx.fillRect(49, 49, 30, 30)
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!)))
      const e = useEditor.getState()
      e.reset()
      e.resize(128, 128)
      const layer = await importLayer(
        new File([blob], 'secret.png', { type: 'image/png' }),
        useEditor.getState().project,
        0,
      )
      e.add([layer])
      e.beginPrivacy()
      e.addRedaction({ kind: 'rect', rect: { x: 0.375, y: 0.375, width: 0.25, height: 0.25 } })
      for (const effect of ['pixelate', 'blur'] as const) {
        e.selectRedaction(null)
        e.configurePrivacy({ effect, strength: 21 })
        e.addRedaction({ kind: 'rect', rect: { x: 0.125, y: 0.125, width: 0.75, height: 0.75 } })
      }
      const bitmap = await createImageBitmap(await renderPng(useEditor.getState().project))
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const digest = await crypto.subtle.digest('SHA-256', ctx.getImageData(0, 0, 128, 128).data)
      results.push({
        digest: Array.from(new Uint8Array(digest)),
        center: Array.from(ctx.getImageData(64, 64, 1, 1).data),
      })
    }
    return results
  })
  expect(outputs[0].center).toEqual(solid)
  expect(outputs[0]).toEqual(outputs[1])
})
