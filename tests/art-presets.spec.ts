import { mkdtemp, rm } from 'node:fs/promises'
import { chromium, expect, test, type Page } from '@playwright/test'
import { artPresetsKey } from '../src/ui/artPresets'
import { button, field, number, seed } from './png-helpers'

async function openPanel(page: Page) {
  await page.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
  await seed(page)
  await page.keyboard.press('Control+d')
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await page.keyboard.press('Control+a')
  await button(page, '艺术拼贴').click()
}

function state(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, dirty, canUndo, canRedo, selectedIds } = useEditor.getState()
    return { project, dirty, canUndo, canRedo, selectedIds }
  })
}

const saved = (page: Page) => page.evaluate((key) => localStorage.getItem(key), artPresetsKey)

test('4C 同一隔离配置重启 Edge 后，另一项目可载入九项参数并一步应用', async ({ baseURL }, info) => {
  const profile = await mkdtemp(info.outputPath('profile-'))
  async function session(run: (page: Page) => Promise<void>) {
    const context = await chromium.launchPersistentContext(profile, {
      baseURL,
      channel: info.project.use.channel,
      viewport: { width: 920, height: 620 },
    })
    try {
      const page = context.pages()[0]
      await openPanel(page)
      await run(page)
    } finally {
      await context.close()
    }
  }
  try {
    await session(async (page) => {
      const before = await state(page)
      await button(page, '撕纸').click()
      await button(page, '重心构图').click()
      await number(page, '最大倾角', 0)
      await number(page, '散落范围', 93)
      await number(page, '重叠程度', 44)
      await number(page, '大小差异', 16)
      await field(page, '阴影').uncheck()
      await field(page, '底色').fill('#efc823')
      await button(page, '我的风格').press('Enter')
      await field(page, '风格名称').fill('  秋日 手账  ')
      await button(page, '保存当前风格').click()
      await expect(button(page, '载入风格 秋日 手账')).toBeVisible()
      expect(JSON.parse((await saved(page))!)).toEqual([
        {
          name: '秋日 手账',
          recipe: {
            mode: 'focus',
            frame: 'torn',
            shadow: false,
            tape: true,
            color: '#efc823',
            tilt: 0,
            spread: 93,
            overlap: 44,
            variation: 16,
          },
        },
      ])
      expect(await state(page)).toEqual(before)
    })
    await session(async (page) => {
      const before = await state(page)
      await field(page, '最大倾角').fill('46')
      await button(page, '我的风格').click()
      await expect(button(page, '保存当前风格')).toBeDisabled()
      await button(page, '载入风格 秋日 手账').click()
      await expect(button(page, '我的风格')).toBeFocused()
      await expect(field(page, '大小差异')).toHaveValue('16')
      await expect(field(page, '散落范围')).toHaveValue('93')
      await expect(field(page, '重叠程度')).toHaveValue('44')
      expect(await state(page)).toEqual(before)
      await button(page, '应用风格').click()
      const { project } = await state(page)
      expect(project.layers[0]).toMatchObject({ x: 160, y: 80 })
      for (const layer of project.layers) {
        expect(layer.rotation).toBe(0)
        expect(layer.decoration).toMatchObject({
          artFrame: 'torn',
          shadow: false,
          tape: true,
          backgroundColor: '#efc823',
        })
      }
      await page.keyboard.press('Control+z')
      expect(await state(page)).toEqual({ ...before, canRedo: true })
    })
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
})

test('4C 同名覆盖和删除需确认，取消与写入失败保留原记录和重做', async ({ page }) => {
  await openPanel(page)
  await button(page, '重新排列').click()
  await page.keyboard.press('Control+z')
  const before = await state(page)
  expect(before.canRedo).toBe(true)
  await button(page, '我的风格').click()
  await field(page, '风格名称').fill('冬日')
  await button(page, '保存当前风格').click()
  await expect(button(page, '载入风格 冬日')).toBeVisible()
  const initial = await saved(page)
  await button(page, '关闭').click()
  await button(page, '胶片').click()
  await button(page, '我的风格').click()
  await button(page, '保存当前风格').click()
  await button(page, '取消').press('Escape')
  await expect(field(page, '风格名称')).toBeFocused()
  expect(await saved(page)).toBe(initial)
  await button(page, '保存当前风格').click()
  await button(page, '确认覆盖').click()
  await expect(field(page, '风格名称')).toBeFocused()
  const updated = await saved(page)
  expect(JSON.parse(updated!)).toMatchObject([{ name: '冬日', recipe: { frame: 'film' } }])
  await page.evaluate((key) => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, value) {
      if (k !== key) return set.call(this, k, value)
      Storage.prototype.setItem = set
      throw new DOMException('Full', 'QuotaExceededError')
    }
  }, artPresetsKey)
  await button(page, '删除风格 冬日').click()
  await button(page, '确认删除').click()
  await expect(page.getByRole('alert')).toContainText('无法写入本机')
  await expect(button(page, '删除风格 冬日')).toBeFocused()
  expect(await saved(page)).toBe(updated)
  await button(page, '删除风格 冬日').click()
  await button(page, '确认删除').click()
  await expect(field(page, '风格名称')).toBeFocused()
  expect(await saved(page)).toBe('[]')
  await expect(button(page, '载入风格 冬日')).toHaveCount(0)
  expect(await state(page)).toEqual(before)
})

test('4C 坏记录须显式重置；读取受限仍可应用内置风格', async ({ page }) => {
  await openPanel(page)
  const before = await state(page)
  await page.evaluate((key) => localStorage.setItem(key, '{'), artPresetsKey)
  await button(page, '我的风格').click()
  await expect(page.getByRole('alert')).toContainText('数据损坏')
  await button(page, '重置本机风格').click()
  await button(page, '取消').click()
  expect(await saved(page)).toBe('{')
  await button(page, '重置本机风格').click()
  await button(page, '确认重置').click()
  await expect(field(page, '风格名称')).toBeFocused()
  expect(await saved(page)).toBe('[]')
  await button(page, '关闭').click()
  await page.evaluate((key) => {
    const get = Storage.prototype.getItem
    Storage.prototype.getItem = function (k) {
      if (k === key) throw new DOMException('Denied', 'SecurityError')
      return get.call(this, k)
    }
  }, artPresetsKey)
  await button(page, '我的风格').click()
  await expect(page.getByRole('alert')).toContainText('无法读取本机风格')
  await expect(button(page, '重置本机风格')).toHaveCount(0)
  await button(page, '关闭').click()
  expect(await state(page)).toEqual(before)
  await button(page, '应用风格').click()
  expect((await state(page)).project.layers[0].decoration?.artFrame).toBe('instant')
})

test('4C 第二窗口占用或改写风格时拒绝旧写入，重新打开可继续保存', async ({ page, context }) => {
  await openPanel(page)
  await button(page, '我的风格').click()
  await field(page, '风格名称').fill('甲')
  const other = await context.newPage()
  await other.goto('/')
  await other.evaluate(
    (key) =>
      new Promise<void>((ready) => {
        void navigator.locks.request(key, () => {
          ready()
          return new Promise<void>((release) =>
            window.addEventListener('release-style', () => release(), { once: true }),
          )
        })
      }),
    artPresetsKey,
  )
  await button(page, '保存当前风格').click()
  await expect(page.getByRole('alert')).toContainText('其他窗口正在保存')
  expect(await saved(page)).toBeNull()
  await other.evaluate((key) => {
    localStorage.setItem(key, '[]')
    window.dispatchEvent(new Event('release-style'))
  }, artPresetsKey)
  await other.close()
  await button(page, '保存当前风格').click()
  await expect(page.getByRole('alert')).toContainText('本机风格已变化')
  expect(await saved(page)).toBe('[]')
  await button(page, '关闭').click()
  await button(page, '我的风格').click()
  await button(page, '保存当前风格').click()
  await expect(button(page, '载入风格 甲')).toBeVisible()
})

test('4C 拒绝隐形名称、合并重复空格，长列表取消或删除后保留键盘位置', async ({ page }) => {
  await openPanel(page)
  await button(page, '我的风格').click()
  const input = field(page, '风格名称')
  const save = button(page, '保存当前风格')
  for (const bad of ['\u200b', '夏\u202e日']) {
    await input.fill(bad)
    await expect(save).toBeDisabled()
  }
  await input.fill('夏  日')
  await save.click()
  await expect(button(page, '载入风格 夏 日')).toBeVisible()
  await input.fill('夏 日')
  await save.click()
  await button(page, '取消').click()
  for (let i = 0; i < 8; i++) {
    await input.fill(`风格 ${i}`)
    await save.click()
    await expect(button(page, `载入风格 风格 ${i}`)).toBeVisible()
  }
  const remove = button(page, '删除风格 夏 日')
  await remove.click()
  await button(page, '取消').press('Escape')
  await expect(remove).toBeFocused()
  await expect(remove).toBeInViewport()
  await remove.press('Enter')
  await button(page, '确认删除').press('Enter')
  const adjacent = button(page, '删除风格 风格 0')
  await expect(adjacent).toBeFocused()
  await expect(adjacent).toBeInViewport()
})
