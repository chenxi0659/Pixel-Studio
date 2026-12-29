import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

const png = PNG.sync.write(new PNG({ width: 2, height: 2 }))
const image = { name: '样图.png', mimeType: 'image/png', buffer: png }

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  await page.evaluate(() => {
    const create = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    const live = new Set<string>()
    URL.createObjectURL = (file) => {
      const url = create(file)
      if (file instanceof File && file.type === 'image/png') live.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      live.delete(url)
      revoke(url)
    }
    Object.assign(window, { live })
  })
})

function liveImages(page: Page) {
  return page.evaluate(() => (window as Window & { live?: Set<string> }).live?.size)
}

test('2A 外部粘贴逐张与整批限额都先于读取，不访问系统剪贴板', async ({ page }) => {
  for (const [sizes, notice] of [
    [[1, 65], '64 MiB'],
    [[64, 64, 64, 64, 1], '256 MiB'],
  ] as const) {
    const reads = await page.evaluate(async (sizes) => {
      let reads = 0
      const files = sizes.map((size) =>
        Object.defineProperties(new File(['x'], '截图', { type: 'image/png' }), {
          size: { value: size * 1024 * 1024 },
          arrayBuffer: { value: () => ++reads },
        }),
      )
      const event = new Event('paste', { cancelable: true })
      window.dispatchEvent(Object.assign(event, { clipboardData: { files } }))
      await new Promise(requestAnimationFrame)
      return reads
    }, sizes)
    await expect(page.locator('.notice')).toContainText(notice)
    expect(reads).toBe(0)
    await expect(page.locator('[data-layer]')).toHaveCount(0)
  }
})

test('2A 后一张越过单图像素上限，整批回收后可重新导入', async ({ page }) => {
  const large = Buffer.from(png)
  // Exercise the dimension check before decode without allocating a large bitmap.
  large.writeUInt32BE(8000, 16)
  large.writeUInt32BE(6001, 20)
  const pending = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+i')
  await (await pending).setFiles([image, { ...image, name: '超限.png', buffer: large }])
  await expect(page.locator('.notice')).toContainText('4800 万')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '撤销 (Ctrl+Z)' })).toBeDisabled()
  expect(await liveImages(page)).toBe(0)
  const retry = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+i')
  await (await retry).setFiles(image)
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  expect(await liveImages(page)).toBe(1)
})

test('2A 新建后仅由内部剪贴板持有的原图在替换快照时释放', async ({ page }) => {
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+i')
  await (await opening).setFiles(image)
  await expect(page.locator('[data-active=true]')).toContainText('样图.png')
  const copy = () =>
    page.evaluate(() => {
      const event = new ClipboardEvent('copy', { cancelable: true, clipboardData: new DataTransfer() })
      window.dispatchEvent(event)
      return event.defaultPrevented
    })
  expect(await copy()).toBe(true)
  page.once('dialog', (dialog) => dialog.accept())
  await page.keyboard.press('Control+n')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await page.keyboard.press('n')
  await page.locator('.upper-canvas').click()
  await page.keyboard.press('v')
  await page.getByText('序号 1', { exact: true }).click()
  expect(await liveImages(page)).toBe(1)
  expect(await copy()).toBe(true)
  expect(await liveImages(page)).toBe(0)
})
