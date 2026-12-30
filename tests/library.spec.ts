import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { chromium, expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { decodeArchive } from '../src/project/archive'
import { enterEditor } from './enterEditor'
import { button, field, seed } from './png-helpers'

const dialog = (page: Page) => page.getByRole('dialog', { name: '素材库', exact: true })
const cards = (page: Page) => dialog(page).getByRole('button', { name: /^预览 / })
const disableAutosave = () => localStorage.setItem('pixel-studio:autosave-mode', 'off')

async function open(page: Page) {
  await page.addInitScript(disableAutosave)
  await page.goto('/')
  await enterEditor(page)
  await button(page, '素材库').press('Space')
  await expect(field(page, '搜索素材')).toBeFocused()
}

function png(name: string, red = 211) {
  const data = new PNG({ width: 32, height: 16 })
  data.data.fill(Buffer.from([red, 10, 33, 255]))
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(data) }
}

async function create(page: Page, name: string) {
  await button(page, '导入素材').click()
  await field(page, '素材包名称').fill(name)
  await expect(button(page, '选择图片并导入')).toBeDisabled()
  await field(page, '我有权使用将要导入的图片').check()
}

async function pick(page: Page, ...files: ReturnType<typeof png>[]) {
  const selection = page.waitForEvent('filechooser')
  await button(page, '选择图片并导入').click()
  await (await selection).setFiles(files)
  await expect(dialog(page)).toHaveAttribute('aria-busy', 'false')
}

test('5 本机素材包和收藏跨进程，删包不破坏已插入的原图与历史', async ({ baseURL }, info) => {
  const profile = await mkdtemp(info.outputPath('materials-'))
  async function session(run: (page: Page) => Promise<void>) {
    const context = await chromium.launchPersistentContext(profile, {
      baseURL,
      channel: info.project.use.channel,
      viewport: { width: 920, height: 620 },
    })
    try {
      const page = context.pages()[0]
      await open(page)
      await run(page)
    } finally {
      await context.close()
    }
  }
  try {
    await session(async (page) => {
      await button(page, '自然装饰').click()
      await expect(button(page, '预览 蕨叶')).toBeVisible()
      await expect(button(page, '下一页')).toBeEnabled()
      await button(page, '预览 雏菊').click()
      await button(page, '收藏素材').click()
      await expect(button(page, '取消收藏')).toBeVisible()
      await create(page, '旅行手帐')
      await pick(page, png('南站.png'), png('北站.png', 110))
      await expect(cards(page)).toHaveCount(2)
      await button(page, '预览 北站.png').click()
      await button(page, '收藏素材').click()
      await expect(button(page, '取消收藏')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(button(page, '素材库')).toBeFocused()
      await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
    })
    await session(async (page) => {
      await button(page, '我的收藏').click()
      await expect(cards(page)).toHaveCount(2)
      await field(page, '搜索素材').fill('旅行  北')
      await expect(cards(page)).toHaveCount(1)
      await dialog(page)
        .getByRole('img', { name: '北站.png' })
        .evaluate((img: HTMLImageElement) => img.decode())
      await button(page, '插入画布').click()
      await expect(button(page, '北站.png')).toBeVisible()
      await button(page, '素材库').click()
      await button(page, '旅行手帐').click()
      await button(page, '删除素材包').click()
      await button(page, '确认删除').click()
      await button(page, '我的收藏').click()
      await expect(cards(page)).toHaveCount(1)
      await expect(button(page, '预览 雏菊')).toBeVisible()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Control+z')
      await expect(page.locator('[data-layer]')).toHaveCount(0)
      await page.keyboard.press('Control+y')
      await expect(field(page, '图片宽度')).toHaveValue('32')
      const saving = page.waitForEvent('download')
      await page.keyboard.press('Control+s')
      const entries = decodeArchive(await readFile(await (await saving).path()))
      const originals = [...entries].filter(([name]) => name.startsWith('assets/'))
      expect(originals).toHaveLength(1)
      expect(Buffer.from(originals[0][1])).toEqual(png('北站.png', 110).buffer)
    })
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('5 失败批次不留半包、可重试、重名不替换、两窗口收藏合并', async ({ page, context }) => {
  await open(page)
  const second = await context.newPage()
  await open(second)
  await expect(button(second, '导入素材')).toBeEnabled()
  await page.bringToFront()
  await create(page, '票根')
  await pick(page, png('首张.png'), { ...png('损坏.png'), buffer: Buffer.from('broken') })
  await expect(dialog(page).getByRole('alert')).toContainText('损坏.png')
  await pick(page, png('重复.png'), png('副本.png'))
  await expect(dialog(page).getByRole('alert')).toContainText('重复')
  await pick(page, png('单张.png'))
  await expect(cards(page)).toHaveCount(1)
  await button(page, '收藏素材').click()
  await expect(button(page, '取消收藏')).toBeVisible()
  await second.bringToFront()
  await button(second, '预览 HELLO').click()
  await button(second, '收藏素材').click()
  await expect(button(second, '取消收藏')).toBeVisible()
  await create(second, '票根')
  await pick(second, png('另一张.png', 210))
  await expect(dialog(second).getByRole('alert')).toBeVisible()
  await page.bringToFront()
  await page.keyboard.press('Escape')
  await button(page, '素材库').click()
  await button(page, '我的收藏').click()
  await expect(cards(page)).toHaveCount(2)
  await expect(button(page, '预览 单张.png')).toBeVisible()
  await expect(button(page, '预览 HELLO')).toBeVisible()
})

test('5 本机库受限仍可用内置图案，短窗预览可见，弹窗隔离快捷键', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB)
    indexedDB.open = (name, version) => {
      if (name !== 'pixel-studio') throw Error('拒绝存储')
      return open(name, version)
    }
  })
  await open(page)
  await expect(dialog(page).getByRole('alert')).toContainText('仍可使用内置素材')
  await expect(button(page, '收藏素材')).toBeDisabled()
  await expect(button(page, '导入素材')).toBeDisabled()
  await field(page, '搜索素材').fill('hello')
  await expect(cards(page)).toHaveCount(1)
  const box = await cards(page).locator('img').boundingBox()
  expect(box?.height).toBeGreaterThan(50)
  await expect(button(page, '插入画布')).toBeInViewport({ ratio: 1 })
  await button(page, '插入画布').press('Enter')
  await expect(button(page, 'HELLO.png')).toBeVisible({ timeout: 12000 })
  await button(page, '素材库').click()
  await button(page, '涂鸦贴纸').click()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Escape')
  await expect(button(page, 'HELLO.png')).toBeVisible()
})

test('5 风格推荐跟随胶片和撕纸，返回焦点及一步撤销恢复多选', async ({ page }) => {
  await page.addInitScript(disableAutosave)
  await seed(page)
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Control+a')
  await button(page, '艺术拼贴').click()
  await button(page, '胶片').click()
  const recommend = page.getByRole('button', { name: /^推荐素材/ })
  await recommend.click()
  for (const name of ['胶片边框', '暖色漏光', '复古日期戳'])
    await expect(button(page, '预览 ' + name)).toBeVisible()
  await expect(button(page, '预览 旧书撕纸')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(recommend).toBeFocused()
  await field(page, '相框').selectOption('torn')
  await recommend.press('Enter')
  await button(page, '预览 旧书撕纸').click()
  await button(page, '插入画布').click()
  await expect(button(page, '素材库')).toBeFocused()
  await expect(page.locator('[data-layer]')).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(button(page, '艺术拼贴')).toBeVisible()
  await expect(page.locator('[data-layer]')).toHaveCount(2)
})

test('5 移走磁盘原件后从素材包复用同图仍可保存项目', async ({ page }, info) => {
  const original = png('瞬间.png')
  const path = info.outputPath(original.name)
  await writeFile(path, original.buffer)
  await open(page)
  await create(page, '工作集')
  await pick(page, original)
  await page.keyboard.press('Escape')
  await expect(button(page, '素材库')).toBeFocused()
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await opening).setFiles(path)
  await expect(button(page, original.name)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await rm(path)
  await button(page, '素材库').click()
  await button(page, '工作集').click()
  await button(page, '插入画布').click()
  await expect(button(page, original.name)).toBeVisible()
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('已发起项目下载')
})

test('5 键盘收藏和取消选图后恢复焦点', async ({ page }) => {
  await open(page)
  await expect(button(page, '收藏素材')).toBeEnabled()
  await button(page, '收藏素材').press('Enter')
  await expect(button(page, '取消收藏')).toBeFocused()
  await create(page, '我的贴纸')
  const prompt = page.waitForEvent('filechooser')
  const trigger = button(page, '选择图片并导入')
  await trigger.press('Enter')
  const chooser = await prompt
  await expect(button(page, '正在导入…')).toBeDisabled()
  await chooser.setFiles([])
  await expect(trigger).toBeFocused()
})

test('5 素材包原图入队后中止索引写入，整包回滚且原收藏保留', async ({ page }) => {
  await open(page)
  await button(page, '收藏素材').click()
  await expect(button(page, '取消收藏')).toBeVisible()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'library' && args[0]?.id === 'index') {
        IDBObjectStore.prototype.put = put
        this.transaction.abort()
        throw new DOMException('中止写入', 'AbortError')
      }
      return put.apply(this, args)
    }
  })
  await create(page, '周末')
  await pick(page, png('回滚.png'))
  await expect(dialog(page).getByRole('alert')).toContainText('无法读写')
  await button(page, '关闭素材库').click()
  await button(page, '素材库').click()
  await expect(button(page, '取消收藏')).toBeVisible()
  await expect(button(page, '周末')).toHaveCount(0)
  await field(page, '素材来源').selectOption({ label: '原创图案' })
  await expect(cards(page)).toHaveCount(16)
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
})

test('内置 Emoji 可分类、按字符查找、查看授权和插入', async ({ page }) => {
  await open(page)
  await button(page, 'Emoji').click()
  await button(page, '下一页').click()
  await expect(button(page, '上一页')).toBeEnabled()
  await field(page, 'Emoji 分类').selectOption({ label: '动物植物' })
  await field(page, '搜索素材').fill('🐼')
  await expect(cards(page)).toHaveCount(1)
  await expect(button(page, '预览 熊猫')).toBeVisible()
  await dialog(page).getByText('来源与许可原文').click()
  await expect(dialog(page).locator('pre')).toContainText('Attribution-ShareAlike 4.0')
  await button(page, '收藏素材').click()
  await button(page, '我的收藏').click()
  await expect(button(page, '预览 熊猫')).toBeVisible()
  await button(page, '插入画布').click()
  await expect(button(page, '熊猫.png')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
})

test('原创图案显示免署名说明，隐藏外部许可详情', async ({ page }) => {
  await open(page)
  await field(page, '素材来源').selectOption({ label: '原创图案' })
  await button(page, '预览 杏桃格纹').click()
  await expect(dialog(page).getByText('可商用、可再分发，无需署名')).toBeVisible()
  await expect(dialog(page).locator('summary')).toHaveCount(0)
})

test('外部许可文件返回 200 HTML 时只显示读取失败提示', async ({ page }) => {
  await open(page)
  await button(page, 'Emoji').click()
  await field(page, '搜索素材').fill('🐼')
  await button(page, '预览 熊猫').click()
  const license = '**/materials/**/*.txt'
  await page.route(license, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><body>错误回退页内容</body></html>',
    }),
  )
  const response = page.waitForResponse(license)
  await dialog(page).getByText('来源与许可原文').click()
  expect((await response).status()).toBe(200)
  await expect(dialog(page).getByText('无法读取许可文件', { exact: true })).toBeVisible()
  await expect(dialog(page)).not.toContainText('错误回退页内容')
})

test('本机包晚于内置素材加载时，跨页保留已选的第 48 张并插入原选择', async ({ page }) => {
  await open(page)
  await create(page, '旅行手帐')
  await pick(page, png('车票.png'))
  await expect(button(page, '预览 车票.png')).toBeVisible()
  await button(page, '关闭素材库').click()

  // 真实读取照常提交，只暂缓本机库下一次只读事务的完成通知。
  const gate = await page.evaluateHandle(() => {
    const gate = { release: null as (() => void) | null }
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args)
      if (this.name === 'pixel-studio-library' && tx.mode === 'readonly') {
        IDBDatabase.prototype.transaction = transaction
        tx.addEventListener('complete', (event) => {
          event.stopImmediatePropagation()
          gate.release = () => tx.oncomplete?.(event)
        })
      }
      return tx
    }
    return gate
  })
  await button(page, '素材库').click()
  await expect.poll(() => gate.evaluate((g) => !!g.release)).toBe(true)
  await expect(cards(page)).toHaveCount(48)
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  const last = cards(page).last()
  await last.click()
  await expect(last).toHaveAttribute('aria-pressed', 'true')
  const name = await last.innerText()
  const src = await last.locator('img').evaluate((img: HTMLImageElement) => img.src)
  const preview = dialog(page).getByRole('img', { name, exact: true })
  await expect(preview).toHaveJSProperty('src', src)

  await gate.evaluate((g) => g.release!())
  await expect(button(page, '旅行手帐')).toBeVisible()
  await expect(button(page, '上一页')).toBeEnabled()
  await expect(cards(page).first()).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toHaveJSProperty('src', src)
  await button(page, '插入画布').click()
  const suffix = src.endsWith('.svg') ? '.png' : src.slice(src.lastIndexOf('.'))
  await expect(button(page, name + suffix)).toBeVisible()
})
