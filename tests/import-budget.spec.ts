import { readFile } from 'node:fs/promises'
import { openArchive } from './budget-project'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'

const png = PNG.sync.write(new PNG({ width: 2, height: 2 }))
const image = { name: '样图.png', mimeType: 'image/png', buffer: png }

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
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

async function importAboveText(page: Page) {
  await page.keyboard.press('t')
  await page.locator('.upper-canvas').click()
  const text = page.getByLabel('文字内容')
  await expect(text).toBeFocused()
  await text.blur()
  const opening = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+i')
  await (await opening).setFiles(image)
  await expect(page.locator('[data-active=true]')).toContainText(image.name)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  return text
}

test('2A 外部粘贴整批排除空文件后再读取，不访问系统剪贴板', async ({ page }) => {
  for (const [sizes, notice] of [
    [[0], '文件为空'],
    [[257, 0], '文件为空'],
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

test('2A 后一张图片尺寸无效，整批回收后可重新导入', async ({ page }) => {
  const large = Buffer.from(png)
  // Exercise the dimension check before decode without allocating a large bitmap.
  large.writeUInt32BE(0, 16)
  const pending = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+i')
  await (await pending).setFiles([image, { ...image, name: '坏图.png', buffer: large }])
  await expect(page.locator('.notice')).toContainText('坏图.png')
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
      const event = new ClipboardEvent('copy', {
        cancelable: true,
        clipboardData: new DataTransfer(),
      })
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

test('2C 撤销导入后，文字失焦才清空重做并释放仅由重做保留的原图', async ({ page }) => {
  const text = await importAboveText(page)
  await page.keyboard.press('Control+z')
  await text.fill('新分支')
  const redo = page.getByRole('button', { name: '重做 (Ctrl+Y)' })
  await expect(redo).toBeEnabled()
  expect(await liveImages(page)).toBe(1)
  await text.blur()
  await expect(redo).toBeDisabled()
  expect(await liveImages(page)).toBe(0)
})

test('2D 保存结算文字后下载失败，清理失效的重做素材且输入可撤销', async ({ page }) => {
  const text = await importAboveText(page)
  await page.keyboard.press('Control+z')
  await text.fill('等待保存')
  await expect(text).toBeFocused()
  expect(await liveImages(page)).toBe(1)
  // Dispatch at the window to start the file task before a pointer click blurs the textarea.
  await page.evaluate(() => {
    const create = URL.createObjectURL
    URL.createObjectURL = (blob) => {
      if (blob instanceof Blob && blob.type === 'application/zip') {
        URL.createObjectURL = create
        throw Error('测试拒绝下载')
      }
      return create(blob)
    }
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true }),
    )
  })
  await expect(page.locator('.notice')).toContainText('测试拒绝下载')
  await expect(page.getByRole('button', { name: '重做 (Ctrl+Y)' })).toBeDisabled()
  expect(await liveImages(page)).toBe(0)
  await page.getByRole('button', { name: '撤销 (Ctrl+Z)' }).click()
  await expect(text).toHaveValue('输入文字')
})

test('2C 输入中拖入新图片，解码前释放已截断重做分支的素材', async ({ page }) => {
  const text = await importAboveText(page)
  await page.keyboard.press('Control+z')
  await text.fill('拖放时结束输入')
  await expect(text).toBeFocused()
  expect(await liveImages(page)).toBe(1)
  const liveBeforeDecode = await page.evaluate(
    async (bytes) => {
      const create = URL.createObjectURL
      const count = new Promise<number | undefined>((resolve) => {
        URL.createObjectURL = (file) => {
          if (file instanceof File && file.name === '新图.png') {
            URL.createObjectURL = create
            resolve((window as Window & { live?: Set<string> }).live?.size)
          }
          return create(file)
        }
      })
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([new Uint8Array(bytes)], '新图.png', { type: 'image/png' }))
      window.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }))
      return count
    },
    [...PNG.sync.write(new PNG({ width: 3, height: 2 }))],
  )
  await expect(page.locator('[data-active=true]')).toContainText('新图.png')
  expect(liveBeforeDecode).toBe(0)
  expect(await liveImages(page)).toBe(1)
  await page.keyboard.press('Control+z')
  await expect(text).toHaveValue('拖放时结束输入')
  await page.keyboard.press('Control+z')
  await expect(text).toHaveValue('输入文字')
})

test('2C 删图后第 80 步为文字输入，失焦才淘汰含原图的最后一条撤销记录', async ({ page }) => {
  const text = await importAboveText(page)
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  const x = page.getByLabel('位置 X')
  const start = Number(await x.inputValue())
  await page.evaluate(() => {
    for (let i = 0; i < 79; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))
  })
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(start + 79, 3)
  await text.fill('第 80 步')
  await expect(text).toBeFocused()
  expect(await liveImages(page)).toBe(1)
  await text.blur()
  expect(await liveImages(page)).toBe(0)
})

test('单张 5000 万、累计 1.32 亿像素的原图可拼图、保存并在空缓存中重新打开', async ({ page }) => {
  test.setTimeout(90000)
  // Preferences are read once on startup. Apply before creating the large batch.
  await page.evaluate(() => localStorage.setItem('pixel-studio:autosave-mode', 'off'))
  await page.reload()
  await enterEditor(page)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 10000
    canvas.height = 5000
    const ctx = canvas.getContext('2d')!
    const files = new DataTransfer()
    for (let i = 0; i < 11; i++) {
      if (i === 1) {
        canvas.width = 4100
        canvas.height = 2000
      }
      ctx.fillStyle = 'rgb(' + i * 20 + ',80,120)'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject()), 'image/jpeg'),
      )
      files.items.add(new File([blob], '原图' + i + '.jpg', { type: blob.type }))
    }
    canvas.width = canvas.height = 0
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, bubbles: true }))
  })
  await expect(page.locator('[data-layer]')).toHaveCount(11, { timeout: 30000 })
  await page.keyboard.press('Control+a')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('自动拼图').click()
  await button('网格').click()
  await button('应用拼图').click()
  const originals = () =>
    page.evaluate(async () => {
      const path = '/src/assets/index.ts'
      const { getAsset } = (await import(path)) as typeof import('../src/assets')
      const store = '/src/core/store.ts'
      const { useEditor } = (await import(store)) as typeof import('../src/core/store')
      const project = useEditor.getState().project
      const sizes = project.layers.map((l) => {
        const { image } = getAsset(l.assetId!)
        return image.naturalWidth * image.naturalHeight
      })
      return {
        width: project.width,
        ids: project.layers.map((l) => l.assetId),
        largest: Math.max(...sizes),
        pixels: sizes.reduce((a, b) => a + b, 0),
      }
    })
  const before = await originals()
  expect(new Set(before.ids).size).toBe(11)
  expect(before.largest).toBe(50000000)
  expect(before.pixels).toBe(132000000)
  expect(before.width).toBe(1056)
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const bytes = await readFile(await (await saving).path())
  await page.goto('about:blank')
  await openArchive(page, bytes, 11)
  expect(await originals()).toEqual(before)
})
