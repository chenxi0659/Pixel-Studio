import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { button, clear, download, field, green, seed, settings } from './png-helpers'

test('copy writes a transparent PNG of the requested selection and holds the editor until completion', async ({
  page,
}) => {
  await seed(page)
  // Intercept only the OS write. Use the browser's actual ClipboardItem and PNG encoder.
  const clip = await page.evaluateHandle(() => {
    let finish!: () => void
    const done = new Promise<void>((resolve) => (finish = resolve))
    const items: ClipboardItem[] = []
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write(input: ClipboardItem[]) {
          items.push(...input)
          return done
        },
      },
    })
    return { items, finish }
  })
  await settings(page)
  await button(page, 'JPEG').click()
  await button(page, '选中对象').click()
  await button(page, '2×').click()
  await field(page, '保持比例').uncheck()
  await field(page, '导出高度').fill('100')
  await button(page, '白色留边').click()
  await button(page, '复制为 PNG').click()
  await expect(page.locator('.ps-shell')).toHaveAttribute('inert', '')
  await page.keyboard.press('Control+z')
  const { types, bytes } = await clip.evaluate(async ({ items }) => {
    const blob = await items[0].getType('image/png')
    return {
      types: items.map((item) => item.types),
      bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
    }
  })
  expect(types).toEqual([['image/png']])
  const image = PNG.sync.read(Buffer.from(bytes))
  expect([image.width, image.height]).toEqual([128, 100])
  const at = (x: number, y: number) => {
    const i = 4 * (y * image.width + x)
    return [...image.data.subarray(i, i + 4)]
  }
  expect(at(64, 17)).toEqual(clear)
  expect(at(64, 18)).toEqual(green)
  expect(at(64, 81)).toEqual(green)
  expect(at(64, 82)).toEqual(clear)
  expect(at(3, 50)).toEqual([0, 0, 255, 255])
  await expect(page.locator('.operation')).toBeVisible()
  await clip.evaluate(({ finish }) => finish())
  await expect(page.locator('.notice')).toContainText('已复制到系统剪贴板')
  await expect(field(page, '图片宽度')).toHaveValue('64')
  await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  await page.keyboard.press('Control+z')
  await expect(field(page, '图片宽度')).toHaveValue('128')
})

test('missing or denied clipboard reports failure and unlocks the editor without downloading', async ({
  page,
}) => {
  await seed(page)
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  for (const denied of [false, true]) {
    await page.evaluate((denied) => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: denied
          ? { write: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) }
          : undefined,
      })
    }, denied)
    await settings(page)
    if (denied) {
      await expect(button(page, '指定区域')).toHaveAttribute('aria-pressed', 'true')
      await expect(field(page, '区域 X')).toHaveValue('1')
      await expect(field(page, '区域宽度')).toHaveValue('16')
    } else {
      await button(page, '指定区域').click()
      await field(page, '区域 X').fill('1')
      await expect(button(page, '复制为 PNG')).toBeDisabled()
      await field(page, '区域宽度').fill('16')
    }
    await button(page, '复制为 PNG').click()
    await expect(page.locator('.notice')).toContainText(denied ? '剪贴板权限' : '不支持复制图片')
    await expect(page.locator('.operation')).toHaveCount(0)
  }
  expect(downloads).toEqual([])
  await page.keyboard.press('Control+z')
  await expect(field(page, '图片宽度')).toHaveValue('128')
})

test('rejects silent PNG fallback and null encoder results before download', async ({ page }) => {
  await seed(page)
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  for (const fallback of [true, false]) {
    await settings(page)
    await button(page, 'WebP').click()
    await page.evaluate((fallback) => {
      const encode = HTMLCanvasElement.prototype.toBlob
      HTMLCanvasElement.prototype.toBlob = function (callback) {
        HTMLCanvasElement.prototype.toBlob = encode
        if (fallback) encode.call(this, callback, 'image/png')
        else callback(null)
      }
    }, fallback)
    await button(page, '确认导出').click()
    await expect(page.locator('.notice')).toContainText(fallback ? '不支持 WebP' : 'WebP 编码失败')
    await expect(page.locator('.operation')).toHaveCount(0)
  }
  expect(downloads).toEqual([])
  await download(page, 320, 160, () => page.keyboard.press('Control+e'))
})
