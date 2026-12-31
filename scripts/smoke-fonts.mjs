import { expect } from '@playwright/test'

export async function verifyFonts(page, saved, saveDialog) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const projectName = 'autosave-a.pixproj'
  await page.context().setOffline(true)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  const specimen = () =>
    page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 380
      canvas.height = 80
      const ctx = canvas.getContext('2d')
      ctx.font = '800 44px "PixelStudio Inter", "PixelStudio Noto Sans SC"'
      ctx.fillText('中文 Pixel 123', 5, 55)
      return canvas.toDataURL()
    })
  if (saved) {
    await button(projectName).click()
    await expect(page.locator('[data-layer]')).toHaveCount(1)
    await page.keyboard.press('Control+a')
    await expect(field('字体')).toHaveValue('Inter')
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.fonts]
            .filter((f) => f.status === 'loaded')
            .map((f) => f.family.replaceAll('"', '')),
        ),
      )
      .toEqual(expect.arrayContaining(['PixelStudio Inter', 'PixelStudio Noto Sans SC']))
    expect(await specimen()).toBe(saved.pixels)
    await button('字体库').click()
    await expect(field('字重')).toHaveValue('800')
    return
  }
  await button('添加文字 (T)').click()
  await page.locator('.upper-canvas').click()
  await field('文字内容').fill('中文 Pixel 123')
  await field('文字内容').blur()
  const before = await specimen()
  await button('字体库').click()
  await button('Inter').click()
  await button('授权原文').click()
  await expect(page.getByRole('dialog')).toContainText('SIL OPEN FONT LICENSE')
  await field('字重').selectOption('800')
  await button('应用字体').click()
  await expect(field('字体')).toHaveValue('Inter')
  const pixels = await specimen()
  expect(pixels).not.toBe(before)
  await page.keyboard.press('Control+s')
  await saveDialog(projectName)
  await expect(page.locator('header')).toContainText(projectName, { timeout: 25000 })
  return { pixels }
}
