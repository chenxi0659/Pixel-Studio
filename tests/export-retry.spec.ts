import { expect, test, type Page } from '@playwright/test'
import { button, download, field, number, seed, settings } from './png-helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
  })
  await seed(page)
})

async function expectPressed(page: Page, ...labels: string[]) {
  for (const label of labels)
    await expect(button(page, label)).toHaveAttribute('aria-pressed', 'true')
}

async function expectClosed(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.operation')).toHaveCount(0)
  await expect(page.locator('.ps-shell')).not.toHaveAttribute('inert', '')
}

async function expectFreshSettings(page: Page) {
  await settings(page)
  await expectPressed(page, '整个画板', '1×', 'PNG')
  await expect(field(page, '保持比例')).toBeChecked()
  await expect(page.getByRole('dialog')).toContainText('输出尺寸 320 × 160 px')
  await button(page, 'JPEG').click()
  await expect(field(page, '压缩质量')).toHaveValue('90')
}

test('a previous download notice cannot cover export actions at 920 × 620', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await settings(page)
  await download(page, 320, 160)
  const notice = page.locator('.notice')
  await expect(notice).toContainText('已发起 PNG 下载')
  await expect(notice).toBeVisible()
  await settings(page)
  // The notice normally expires after six seconds. It must disappear when the dialog opens.
  await expect(notice).toBeHidden({ timeout: 750 })
  await button(page, '指定区域').click()
  await button(page, 'JPEG').click()
  await expect(notice).toBeHidden({ timeout: 750 })
  await button(page, '取消').click()
  await expectClosed(page)
  await expect(notice).toHaveCount(0, { timeout: 750 })
})

async function failWebP(page: Page) {
  await settings(page)
  await button(page, '选中对象').click()
  await button(page, '2×').click()
  await button(page, 'WebP').click()
  await field(page, '压缩质量').fill('67')
  // Make the browser's own encoder fail once without exhausting GPU memory.
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      HTMLCanvasElement.prototype.toBlob = encode
      this.width = 0
      encode.call(this, callback, type, quality)
    }
  })
  await button(page, '确认导出').click()
  await expect(page.locator('.notice')).toContainText('WebP 编码失败')
  await expectClosed(page)
}

test('failed selection encoding can be retried once and a download clears the draft', async ({
  page,
}) => {
  await failWebP(page)
  await settings(page, 'WebP')
  await expectPressed(page, '选中对象', '2×', 'WebP')
  await expect(field(page, '压缩质量')).toHaveValue('67')
  await expect(page.getByRole('dialog')).toContainText('输出尺寸 128 × 64 px')
  await expect(page.locator('.notice')).toBeHidden({ timeout: 750 })
  const next = page.waitForEvent('download')
  await button(page, '确认导出').click()
  const file = await next
  expect(file.suggestedFilename()).toBe('Pixel Studio.webp')
  expect(await file.failure()).toBeNull()
  await expectClosed(page)
  await expectFreshSettings(page)
})

for (const outcome of ['cancel', 'error'] as const) {
  test(`native save ${outcome} keeps the region, size, fit and JPEG quality until dismissed or saved`, async ({
    page,
  }) => {
    // Switch only the saving boundary to Tauri after normal browser startup and image import.
    const calls = await page.evaluateHandle((outcome) => {
      const calls: string[] = []
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          async invoke(command: string, bytes: Uint8Array) {
            const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
            calls.push(`${command} ${image.width}×${image.height}`)
            image.close()
            if (calls.length > 1) return true
            if (outcome === 'error') throw new Error('保存失败：目标文件被占用')
            return false
          },
        },
      })
      return calls
    }, outcome)
    await settings(page)
    await button(page, '指定区域').click()
    await button(page, 'JPEG').click()
    await field(page, '保持比例').uncheck()
    await button(page, '白色留边').click()
    const values = {
      '区域 X': '144',
      '区域 Y': '68',
      区域宽度: '64',
      区域高度: '24',
      导出宽度: '192',
      导出高度: '120',
      压缩质量: '73',
    }
    for (const [name, value] of Object.entries(values)) await field(page, name).fill(value)
    await button(page, '确认导出').click()
    const saved = 'save_jpeg 192×120'
    await expect.poll(() => calls.jsonValue()).toEqual([saved])
    await expectClosed(page)
    if (outcome === 'error') await expect(page.locator('.notice')).toContainText('目标文件被占用')

    await settings(page, 'JPEG')
    await expectPressed(page, '指定区域', 'JPEG', '白色留边')
    await expect(field(page, '保持比例')).not.toBeChecked()
    for (const [name, value] of Object.entries(values))
      await expect(field(page, name)).toHaveValue(value)
    if (outcome === 'cancel') {
      await button(page, '取消').click()
      expect(await calls.jsonValue()).toEqual([saved])
    } else {
      await button(page, '确认导出').click()
      await expect(page.locator('.notice')).toContainText('JPEG 已导出')
      expect(await calls.jsonValue()).toEqual([saved, saved])
    }
    await expectClosed(page)
    await expectFreshSettings(page)
  })
}

test('denied PNG copy retains the JPEG settings until a successful copy', async ({ page }) => {
  const copies = await page.evaluateHandle(() => {
    const copies: string[] = []
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async write([item]: ClipboardItem[]) {
          const image = await createImageBitmap(await item.getType('image/png'))
          copies.push(`${image.width}×${image.height}`)
          image.close()
          if (copies.length === 1) throw new DOMException('Denied', 'NotAllowedError')
        },
      },
    })
    return copies
  })
  await settings(page)
  await button(page, '选中对象').click()
  await button(page, 'JPEG').click()
  await field(page, '压缩质量').fill('42')
  await field(page, '保持比例').uncheck()
  await button(page, '居中裁切').click()
  await field(page, '导出高度').fill('48')
  await button(page, '复制为 PNG').click()
  await expect(page.locator('.notice')).toContainText('剪贴板权限')
  await expectClosed(page)
  expect(await copies.jsonValue()).toEqual(['64×48'])
  await settings(page, 'JPEG')
  await expectPressed(page, '选中对象', 'JPEG', '居中裁切')
  await expect(field(page, '压缩质量')).toHaveValue('42')
  await expect(page.getByRole('dialog')).toContainText('输出尺寸 64 × 48 px')
  await button(page, '复制为 PNG').click()
  await expect(page.locator('.notice')).toContainText('已复制到系统剪贴板')
  expect(await copies.jsonValue()).toEqual(['64×48', '64×48'])
  await expectClosed(page)
  await expectFreshSettings(page)
})

for (const [scope, format, invalid, endpoint, key] of [
  ['指定区域', 'JPEG', '101', '100', 'End'],
  ['选中对象', 'WebP', '0', '1', 'Home'],
] as const) {
  test(`quality slider retry: ${key} and click restore ${endpoint}`, async ({ page }) => {
    const quality = field(page, '压缩质量')
    const slider = field(page, '压缩质量滑块')
    const confirm = button(page, '确认导出')
    await settings(page)
    await button(page, scope).click()
    await button(page, format).click()
    await quality.fill(invalid)
    await button(page, '复制为 PNG').click()
    await expect(page.locator('.notice')).toContainText('不支持复制图片')
    await expectClosed(page)
    await settings(page, format)
    await expectPressed(page, scope, format)
    await expect(quality).toHaveValue(invalid)

    // Edge already clamps the thumb, so neither action moves it or fires a change event.
    for (const action of [key, 'click']) {
      if (action === 'click') await quality.fill(invalid)
      await expect(slider).toHaveValue(endpoint)
      await expect(confirm).toBeDisabled()
      if (action === 'click') {
        const box = await slider.boundingBox()
        if (!box) throw new Error('Missing quality slider')
        const x = key === 'Home' ? 2 : box.width - 2
        await slider.click({ position: { x, y: box.height / 2 } })
      } else await slider.press(key)
      await expect(quality).toHaveValue(endpoint)
      await expect(confirm).toBeEnabled()
    }
  })
}

test('dismissing a retry does not bring back a previous copy error', async ({ page }) => {
  await settings(page)
  await button(page, 'JPEG').click()
  await button(page, '2×').click()
  await field(page, '压缩质量').fill('63')
  await button(page, '复制为 PNG').click()
  await expect(page.locator('.notice')).toContainText('不支持复制图片')
  await expectClosed(page)
  await settings(page, 'JPEG')
  await expectPressed(page, 'JPEG', '2×')
  await expect(field(page, '压缩质量')).toHaveValue('63')
  await page.keyboard.press('Escape')
  await expectClosed(page)
  await expect(page.locator('.notice')).toHaveCount(0, { timeout: 750 })
  await expectFreshSettings(page)
})

test('Ctrl+E exports the board independently of a pending custom retry', async ({ page }) => {
  await failWebP(page)
  await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  await settings(page, 'WebP')
  await expectPressed(page, '选中对象', '2×', 'WebP')
  await expect(field(page, '压缩质量')).toHaveValue('67')
})

test('6A 改选格式不会被失败草稿覆盖，仍保留范围与尺寸', async ({ page }) => {
  await failWebP(page)
  await settings(page, 'JPEG')
  await expectPressed(page, '选中对象', '2×', 'JPEG')
  await expect(field(page, '压缩质量')).toHaveValue('67')
  await button(page, '取消').click()
  await expectFreshSettings(page)
})

test('editing the selected layer discards a pending export retry', async ({ page }) => {
  await failWebP(page)
  await number(page, '图片宽度', 48)
  await expectFreshSettings(page)
})

test('deselecting and reselecting the same layer discards a pending export retry', async ({
  page,
}) => {
  await failWebP(page)
  const active = page.locator('[data-layer][data-active=true]')
  await page.keyboard.press('Escape')
  await expect(active).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await expect(active).toHaveCount(1)
  await expectFreshSettings(page)
})
