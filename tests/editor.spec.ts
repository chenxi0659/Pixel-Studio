import { readFile } from 'node:fs/promises'
import { test, expect, type Locator, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { exportBoard } from './png-helpers'

function solid(name: string, width: number, height: number, channel: number) {
  const png = new PNG({ width, height })
  png.data.fill(0)
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i + channel] = 255
    png.data[i + 3] = 255
  }
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(png) }
}
async function choose(page: Page, ...files: ReturnType<typeof solid>[]) {
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByRole('button', { name: '导入图片' }).click()
  await (await chooser).setFiles(files)
  await expect(page.getByRole('button', { name: files.at(-1)!.name, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
}
async function setNumber(page: Page, label: string, value: number) {
  const input = page.getByRole('spinbutton', { name: label })
  await input.fill(String(value))
  await input.press('Enter')
  await expect(input).toHaveValue(String(value))
}
async function download(page: Page) {
  const next = page.waitForEvent('download')
  await exportBoard(page)
  return PNG.sync.read(await readFile(await (await next).path()))
}
function pixel(png: PNG, x: number, y: number) {
  const i = (y * png.width + x) * 4
  return Array.from(png.data.subarray(i, i + 4))
}

test('4K file chooser, layer selection, transform history and actual PNG download', async ({
  page,
}) => {
  await page.goto('/')
  await enterEditor(page)
  await page.getByRole('button', { name: '尺寸预设' }).click()
  await page.getByRole('menuitem', { name: /4K/ }).click()
  await expect(page.getByLabel('画布宽度')).toHaveValue('3840')
  await choose(page, solid('red.png', 160, 80, 0), solid('blue.png', 72, 48, 2))
  await setNumber(page, '位置 X', 4000)
  await page.getByRole('button', { name: 'red.png' }).click()
  await expect(page.getByLabel('图片宽度')).toHaveValue('160')
  await setNumber(page, '图片宽度', 320)
  await expect(page.getByLabel('图片高度')).toHaveValue('160')
  await setNumber(page, '旋转角度', 90)
  await setNumber(page, '位置 X', 500)
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
  await expect(page.getByLabel('位置 X')).toHaveValue('1920')
  await expect(page.getByLabel('旋转角度')).toHaveValue('0')
  await expect(page.getByLabel('图片宽度')).toHaveValue('160')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+y')
  await expect(page.getByLabel('位置 X')).toHaveValue('500')
  await expect(page.getByLabel('旋转角度')).toHaveValue('90')
  await expect(page.getByLabel('图片宽度')).toHaveValue('320')
  const png = await download(page)
  expect([png.width, png.height]).toEqual([3840, 2160])
  expect(pixel(png, 500, 950)).toEqual([255, 0, 0, 255])
  expect(pixel(png, 600, 1080)).toEqual([0, 0, 0, 0])
  // No selection border, handles or outside blue image may leak into the PNG.
  let opaque = 0
  for (let i = 3; i < png.data.length; i += 4) if (png.data[i]) opaque++
  expect(opaque).toBe(160 * 320)
})
test('drop, pointer drag, panning, layer shortcuts and input focus', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await setNumber(page, '画布宽度', 640)
  await setNumber(page, '画布高度', 360)
  const drag = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], 'green.png', { type: 'image/png' }))
      return data
    },
    Array.from(solid('green.png', 200, 120, 1).buffer),
  )
  const canvas = page.locator('canvas.upper-canvas')
  await canvas.dispatchEvent('drop', { dataTransfer: drag })
  await drag.dispose()
  const x = page.getByLabel('位置 X')
  await expect(x).toHaveValue('320')
  await page.keyboard.press('1')
  const bounds = (await canvas.boundingBox())!
  const cx = bounds.x + bounds.width / 2,
    cy = bounds.y + bounds.height / 2
  async function move(dx: number, dy: number) {
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + dx, cy + dy, { steps: 8 })
    await page.mouse.up()
  }
  await move(45, 20)
  await expect(x).toHaveValue('365')
  await expect(page.getByLabel('位置 Y')).toHaveValue('200')
  await page.keyboard.press('Control+z')
  await expect(x).toHaveValue('320')
  await page.keyboard.press('Control+Shift+z')
  await expect(x).toHaveValue('365')
  await page.keyboard.down('Space')
  await move(120, 80)
  await page.keyboard.up('Space')
  await expect(x).toHaveValue('365')
  await page.mouse.click(cx, cy)
  await expect(page.getByLabel('画布宽度')).toHaveValue('640')
  await page.mouse.click(cx + 165, cy + 100)
  await expect(x).toHaveValue('365')
  await x.focus()
  await x.press('Delete')
  await x.press('Escape')
  await expect(x).toHaveValue('365')
  await page.keyboard.press('Control+d')
  await expect(page.getByRole('button', { name: 'green.png 副本' })).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('button', { name: 'green.png 副本' })).toHaveCount(0)
  const png = await download(page)
  expect([png.width, png.height]).toEqual([640, 360])
  expect(pixel(png, 365, 200)).toEqual([0, 255, 0, 255])
  expect(pixel(png, 0, 0)).toEqual([0, 0, 0, 0])
})
test('unscaled odd-sized imports preserve original RGB without half-pixel interpolation', async ({
  page,
}) => {
  await page.goto('/')
  await enterEditor(page)
  const row = new PNG({ width: 3, height: 1 })
  row.data = Buffer.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255])
  await choose(page, { name: 'rgb.png', mimeType: 'image/png', buffer: PNG.sync.write(row) })
  const png = await download(page)
  expect(pixel(png, 959, 540)).toEqual([255, 0, 0, 255])
  expect(pixel(png, 960, 540)).toEqual([0, 255, 0, 255])
  expect(pixel(png, 961, 540)).toEqual([0, 0, 255, 255])
})
test('Esc rolls back a live drag in the rendered preview as well as the model', async ({
  page,
}) => {
  await page.goto('/')
  await enterEditor(page)
  await choose(page, solid('drag.png', 400, 200, 0))
  await page.keyboard.press('1')
  const bounds = (await page.locator('.upper-canvas').boundingBox())!
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 75, y + 25, { steps: 8 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByLabel('画布宽度')).toBeVisible()
  await page.mouse.click(x + 220, y)
  await expect(page.getByLabel('画布宽度')).toBeVisible()
  await page.mouse.click(x, y)
  await expect(page.getByLabel('位置 X')).toHaveValue('960')
  await expect(page.getByLabel('位置 Y')).toHaveValue('540')
})
test('imports JPEG, WebP and BMP and rejects invalid input without losing layers', async ({
  page,
}) => {
  await page.goto('/')
  await enterEditor(page)
  const files = await page.evaluate(async () => {
    const source = document.createElement('canvas')
    source.width = 37
    source.height = 29
    const ctx = source.getContext('2d')!
    ctx.fillStyle = 'cyan'
    ctx.fillRect(0, 0, 37, 29)
    return Promise.all(
      ['jpeg', 'webp'].map(async (ext) => {
        const type = 'image/' + ext
        const blob = await new Promise<Blob>((resolve) =>
          source.toBlob((blob) => resolve(blob!), type),
        )
        return {
          name: 'sample.' + ext,
          mimeType: type,
          bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
        }
      }),
    )
  })
  const bmp = Buffer.alloc(58)
  bmp.write('BM')
  for (const [offset, value] of [
    [2, 58],
    [10, 54],
    [14, 40],
    [18, 1],
    [22, 1],
    [34, 4],
  ])
    bmp.writeUInt32LE(value, offset)
  bmp.writeUInt16LE(1, 26)
  bmp.writeUInt16LE(24, 28)
  bmp[56] = 255
  await choose(
    page,
    ...files.map(({ name, mimeType, bytes }) => ({ name, mimeType, buffer: Buffer.from(bytes) })),
    { name: 'pixel.bmp', mimeType: 'image/bmp', buffer: bmp },
  )
  for (const file of files)
    await expect(page.getByRole('button', { name: file.name })).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+i')
  await (
    await chooser
  ).setFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
  await expect(page.getByRole('status')).toContainText('invalid.png')
  await expect(page.locator('footer')).toContainText('3 个图层')
})

test.describe('1B import and layer controls', () => {
  async function tryBlockedDelete(page: Page, remove: Locator) {
    // Use the actual coordinates: locator.click() would wait until the editor is interactive.
    const box = (await remove.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.press('Delete')
  }

  test('header and Ctrl+I import without a duplicate rail action; busy import blocks deletion', async ({
    page,
  }) => {
    await page.goto('/')
    await enterEditor(page)
    // Keep Playwright's interception active between both opens. Otherwise Edge
    // can dispatch cancel on the second input before the new listener is armed.
    let openings = 0
    page.on('filechooser', () => openings++)
    await choose(page, solid('header.png', 48, 24, 0))
    const rail = page.getByRole('complementary', { name: '工具栏' })
    const remove = page.locator('.ps-layers button[aria-label^="删除图层"]')
    await expect(remove).toBeEnabled()

    // Keep the chooser open to hold the import in flight without slowing down decoding.
    const pending = page.waitForEvent('filechooser')
    await page.keyboard.press('Control+i')
    const chooser = await pending
    await expect(page.locator('.ps-shell')).toHaveAttribute('inert', '')
    await tryBlockedDelete(page, remove)
    await chooser.setFiles(solid('shortcut.png', 73, 35, 1))
    await expect(page.getByRole('button', { name: 'shortcut.png' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByLabel('图片宽度')).toHaveValue('73')
    await expect(page.getByRole('button', { name: 'header.png' })).toBeVisible()
    await expect(page.locator('[data-layer]')).toHaveCount(2)
    await expect(rail.getByRole('button', { name: /文字/ })).toBeVisible()
    await expect(rail.getByRole('button', { name: /导入/ })).toHaveCount(0)
    expect(openings).toBe(2)
  })

  test('the layer heading owns the only delete button and the panel has no add-text action', async ({
    page,
  }) => {
    await page.goto('/')
    await enterEditor(page)
    const panel = page.locator('.ps-layers')
    const heading = panel.getByRole('heading')
    const remove = heading.getByRole('button', { name: /^删除图层/ })
    await expect(heading.getByRole('button', { name: '添加图片图层' })).toBeEnabled()
    await expect.soft(remove).toBeDisabled()
    await choose(page, solid('layer.png', 48, 24, 0))
    await expect(panel.getByRole('button', { name: /^删除图层/ })).toHaveCount(1)
    await expect.soft(panel.getByRole('button', { name: /添加文字/ })).toHaveCount(0)
    await expect(remove).toBeEnabled()
  })

  test('empty selection, a locked member and crop mode prevent deletion', async ({ page }) => {
    await page.goto('/')
    await enterEditor(page)
    await choose(page, solid('free.png', 64, 48, 0), solid('locked.png', 64, 48, 1))
    const panel = page.locator('.ps-layers')
    const rows = panel.locator('[data-layer]')
    const remove = panel.locator('button[aria-label^="删除图层"]')
    const free = panel.getByRole('button', { name: 'free.png' })
    await page.keyboard.press('Escape')
    await expect(panel.locator('[data-active=true]')).toHaveCount(0)
    await expect(remove).toBeDisabled()

    await panel.getByRole('button', { name: 'locked.png' }).click()
    await rows.filter({ hasText: 'locked.png' }).getByLabel('锁定图层').click()
    // The last selected layer is editable; the other selected layer still blocks the batch.
    await free.click({ modifiers: ['Control'] })
    await expect(panel.locator('[data-active=true]')).toHaveCount(2)
    await expect(remove).toBeDisabled()
    await tryBlockedDelete(page, remove)
    await expect(rows).toHaveCount(2)

    await free.click()
    await expect(remove).toBeEnabled()
    await page.getByRole('button', { name: '裁剪 (C)' }).click()
    await expect(panel).toHaveAttribute('inert', '')
    await tryBlockedDelete(page, remove)
    await expect(rows).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(panel).not.toHaveAttribute('inert', '')
    await expect(remove).toBeEnabled()
  })

  test('only delete uses the danger hover color and deleting a selection takes one undo', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await enterEditor(page)
    await choose(page, solid('first.png', 36, 24, 0), solid('second.png', 32, 20, 2))
    const panel = page.locator('.ps-layers')
    const danger = await panel.evaluate((node) => {
      const sample = document.createElement('span')
      sample.style.color = 'var(--danger)'
      node.append(sample)
      const color = getComputedStyle(sample).color
      sample.remove()
      return color
    })
    const copy = panel.getByRole('button', { name: /^复制图层/ })
    await copy.hover()
    await expect(copy).not.toHaveCSS('color', danger)
    await panel.getByRole('button', { name: 'first.png' }).click({ modifiers: ['Control'] })
    const lock = panel.getByRole('button', { name: '锁定所选图层' })
    await lock.hover()
    await expect(lock).not.toHaveCSS('color', danger)
    const remove = panel.getByRole('button', { name: /^删除图层/ })
    await remove.hover()
    await expect(remove).toHaveCSS('color', danger)
    await remove.click()
    await expect(panel.locator('[data-layer]')).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(panel.locator('[data-active=true]')).toHaveText(['second.png', 'first.png'])
  })
})
