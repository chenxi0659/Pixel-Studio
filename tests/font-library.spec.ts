import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { button, field, number, download } from './png-helpers'
import { enterEditor } from './enterEditor'

test('离线字体检索、收藏、取消、字重、撤销与冷重开后混排像素一致', async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
  await context.route('**/*', (route) =>
    new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort(),
  )
  await page.setViewportSize({ width: 920, height: 620 })
  await page.goto('/')
  await enterEditor(page)
  await number(page, '画布宽度', 480)
  await number(page, '画布高度', 240)
  await button(page, '添加文字 (T)').click()
  await page.locator('.upper-canvas').click()
  await field(page, '文字内容').fill('中文 Pixel 123')
  await field(page, '文字内容').blur()
  const png = async (p: typeof page) =>
    (await download(p, 480, 240, () => p.keyboard.press('Control+e'))).data
  const original = await png(page)
  await button(page, '字体库').click()
  await field(page, '搜索字体').fill('inter')
  await button(page, 'Inter').click()
  await button(page, '收藏 Inter').click()
  await button(page, '授权原文').click()
  await expect(page.getByRole('dialog')).toContainText('SIL OPEN FONT LICENSE')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await png(page)).equals(original)).toBeTruthy()
  await button(page, '字体库').click()
  await button(page, '收藏').click()
  await button(page, 'Inter').click()
  await field(page, '字重').selectOption('800')
  await button(page, '应用字体').click()
  await expect(field(page, '字体')).toHaveValue('Inter')
  const mixed = await png(page)
  expect(mixed.equals(original)).toBeFalsy()
  expect(
    await page.evaluate(() =>
      [...document.fonts]
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family.replaceAll('"', '')),
    ),
  ).toEqual(expect.arrayContaining(['PixelStudio Inter', 'PixelStudio Noto Sans SC']))
  await page.keyboard.press('Control+z')
  expect((await png(page)).equals(original)).toBeTruthy()
  await page.keyboard.press('Control+y')
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const buffer = await readFile(await (await saving).path())
  const fresh = await context.newPage()
  await fresh.goto('/')
  await enterEditor(fresh)
  const opening = fresh.waitForEvent('filechooser')
  await fresh.keyboard.press('Control+o')
  await (await opening).setFiles({ name: '混排.pixproj', mimeType: 'application/zip', buffer })
  await expect(fresh.locator('[data-layer]')).toHaveCount(1)
  expect((await png(fresh)).equals(mixed)).toBeTruthy()
})

test('全部离线字体能加载，字重和中文回退均改变真实像素', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/fonts.ts'
    const { fonts, ensureFont, fontStack } = (await import(path)) as typeof import('../src/fonts')
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 80
    const ctx = canvas.getContext('2d')!
    function pixels(stack: string, weight: number, text: string) {
      ctx.clearRect(0, 0, 400, 80)
      ctx.font = weight + ' 44px ' + stack
      ctx.fillText(text, 10, 55)
      return canvas.toDataURL()
    }
    const failed = []
    for (const f of fonts) {
      await ensureFont(f.family)
      const stack = fontStack(f.family)
      if (f.max !== f.min && pixels(stack, f.max, 'ABC 123') === pixels(stack, f.min, 'ABC 123'))
        failed.push(f.family)
    }
    const chinese = (family: string) => pixels(fontStack(family), 400, '中文测试')
    return {
      failed,
      count: fonts.length,
      fallback: chinese('Inter') === chinese('Noto Sans SC'),
      different: chinese('Inter') !== chinese('LXGW WenKai'),
    }
  })
  expect(result).toEqual({ failed: [], count: 15, fallback: true, different: true })
})
