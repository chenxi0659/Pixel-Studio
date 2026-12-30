import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

function photo(name: string, red: number) {
  const image = new PNG({ width: 30, height: 20 })
  for (let i = 0; i < image.data.length; i += 4) image.data.set([red, 30, 70, 255], i)
  return { name, mimeType: 'image/png', buffer: PNG.sync.write(image) }
}

async function quick(page: Page, photos: ReturnType<typeof photo>[]) {
  const picker = page.waitForEvent('filechooser')
  await button(page, '快速拼图').click()
  await (await picker).setFiles(photos)
  await expect(page.locator('.operation')).toHaveCount(0)
}

async function state(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { project, canUndo, canRedo, dirty, selectedIds, presetEdit } = useEditor.getState()
    return { project, canUndo, canRedo, dirty, selectedIds, preview: presetEdit?.mode ?? null }
  })
}

test('窄窗新建：超限留在表单，取消不改项目，确认以所选尺寸开始且没有撤销历史', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await page.goto('/')
  const start = page.getByRole('main', { name: '启动选择' })
  await expect(start).toBeVisible()
  const original = await state(page)
  const width = page.getByLabel('宽度', { exact: true })
  const height = page.getByLabel('高度', { exact: true })
  await button(page, '新建项目').click()
  await width.fill('8192')
  await height.fill('4097')
  const create = button(page, '创建画布')
  await expect(create).toBeDisabled()
  await expect(start.getByRole('alert')).toContainText('总像素不能超过')
  await width.fill('42.5')
  await expect(create).toBeDisabled()
  await expect(start.getByRole('alert')).toContainText('整数')
  await button(page, '竖屏').click()
  await expect(width).toHaveValue('1080')
  await expect(height).toHaveValue('1920')
  await expect(create).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(button(page, '新建项目')).toBeFocused()
  await expect(width).toHaveCount(0)
  expect(await state(page)).toEqual(original)
  await button(page, '新建项目').click()
  await width.fill('731')
  await height.fill('1245')
  await create.click()
  await expect(page.locator('canvas.upper-canvas')).toBeVisible()
  await expect(page.getByLabel('画布宽度')).toHaveValue('731')
  await expect(page.getByLabel('画布高度')).toHaveValue('1245')
  await page.keyboard.press('Control+z')
  expect(await state(page)).toMatchObject({
    project: { width: 731, height: 1245, layers: [] },
    dirty: false,
    canUndo: false,
    canRedo: false,
  })
})

test('启动选择和新建表单不接收图片，进入自由画布后可粘贴与拖放', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('main', { name: '启动选择' })
  await expect(start).toBeVisible()
  const original = await state(page)
  // Dispatch local files only. The window must prevent browser drop navigation even at startup.
  const send = (kind: 'paste' | 'drop') =>
    page.evaluate(
      ({ kind, bytes }) => {
        const files = new DataTransfer()
        files.items.add(new File([Uint8Array.from(bytes)], `${kind}.png`, { type: 'image/png' }))
        const event =
          kind === 'paste'
            ? new ClipboardEvent('paste', { clipboardData: files, cancelable: true, bubbles: true })
            : new DragEvent('drop', { dataTransfer: files, cancelable: true, bubbles: true })
        document.dispatchEvent(event)
        return event.defaultPrevented
      },
      { kind, bytes: [...photo('test.png', 80).buffer] },
    )
  expect(await send('drop')).toBe(true)
  expect(await send('paste')).toBe(false)
  await button(page, '新建项目').click()
  expect(await send('paste')).toBe(false)
  expect(await send('drop')).toBe(true)
  await button(page, '取消').click()
  expect(await state(page)).toEqual(original)
  await button(page, '自由画布').click()
  await expect(page.locator('canvas.upper-canvas')).toBeVisible()
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  expect(await send('paste')).toBe(true)
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  expect(await send('drop')).toBe(true)
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  expect((await state(page)).project.layers.map((layer) => layer.name)).toEqual([
    'paste.png',
    'drop.png',
  ])
})

test('启动拼图上限 100 张可按动态布局预览并提交，撤销还原完整选择', async ({ page }) => {
  await page.goto('/')
  const files = Array.from({ length: 100 }, (_, i) => photo(`${i}.png`, i))
  await quick(page, files)
  const chooser = page.getByRole('dialog', { name: '快速拼图' })
  await expect(chooser).toContainText('100 张图片')
  const imported = await state(page)
  expect(imported.selectedIds).toHaveLength(100)
  await chooser.locator('[data-preset-layout]:enabled').first().click()
  await button(page, '应用预设').click()
  const { project } = await state(page)
  expect(project.layers).toHaveLength(1)
  expect(project.layers[0].preset?.windows.map(({ image }) => image.name)).toEqual(
    files.map((file) => file.name),
  )
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual({ ...imported, canRedo: true })
})

test('启动拼图：取消、数量超限和坏图均保留入口与空文档，重新选择只导入新批次', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('main', { name: '启动选择' })
  await expect(start).toBeVisible()
  const original = await state(page)
  const red = photo('红.png', 255)
  await quick(page, [])
  await expect(start).toBeVisible()
  for (const files of [
    [red],
    Array.from({ length: 101 }, (_, i) => ({ ...red, name: `${i}.png` })),
  ]) {
    await quick(page, files)
    await expect(page.locator('.notice')).toContainText('2–100')
    expect(await state(page)).toEqual(original)
  }
  await quick(page, [red, { ...red, name: '损坏.png', buffer: Buffer.from('broken') }])
  await expect(page.locator('.notice')).toContainText('损坏.png')
  await expect(start).toBeVisible()
  expect(await state(page)).toEqual(original)
  await quick(page, [photo('A.png', 20), photo('B.png', 120)])
  const chooser = page.getByRole('dialog', { name: '快速拼图' })
  await chooser.getByRole('button', { name: '取消' }).click()
  await expect(chooser).toHaveCount(0)
  const result = await state(page)
  expect(result.project.layers.map((layer) => layer.name)).toEqual(['A.png', 'B.png'])
  expect(result.selectedIds).toEqual(result.project.layers.map((layer) => layer.id))
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual({ ...original, canRedo: true })
})

test('启动拼图：直接选布局，Esc 只撤销预览，应用后可一步撤销并重做', async ({ page }) => {
  await page.goto('/')
  await quick(page, [photo('一.png', 120), photo('二.png', 15)])
  const chooser = page.getByRole('dialog', { name: '快速拼图' })
  await expect(chooser.locator('[data-preset-layout]')).toHaveCount(10)
  const imported = await state(page)
  expect(imported.selectedIds).toHaveLength(2)
  await chooser.getByRole('button', { name: /左右等分/ }).click()
  await expect(button(page, '应用预设')).toBeVisible()
  expect(await state(page)).toEqual({ ...imported, preview: 'create' })
  await page.keyboard.press('Escape')
  expect(await state(page)).toEqual(imported)
  await button(page, '快速拼图').click()
  await chooser.getByRole('button', { name: /左右等分/ }).click()
  await button(page, '应用预设').click()
  const applied = await state(page)
  expect(applied.project.version).toBe(3)
  expect(applied.project.layers).toHaveLength(1)
  expect(applied.project.layers[0].preset?.windows).toHaveLength(2)
  await page.keyboard.press('Control+z')
  expect(await state(page)).toEqual({ ...imported, canRedo: true })
  await page.keyboard.press('Control+y')
  expect(await state(page)).toEqual(applied)
})
