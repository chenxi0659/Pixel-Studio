import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { enterEditor } from './enterEditor'
import { button, clear } from './png-helpers'

const palette = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 0, 255],
]
function image(name: string, pixel: (x: number, y: number) => number[]) {
  const png = new PNG({ width: 128, height: 128 })
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) png.data.set(pixel(x, y), 4 * (128 * y + x))
  return { name: name + '.png', mimeType: 'image/png', buffer: PNG.sync.write(png) }
}

// The target colors differ from the actual sources. Copying the target would fail.
const target = image('target', (x, y) => {
  if (Math.abs(x - 48) < 10 && Math.abs(y - 48) < 10) return clear
  const [r, g, b] = palette[Number(x >= 64) + 2 * Number(y >= 64)]
  const alpha = Math.abs(x - 80) < 10 && Math.abs(y - 48) < 10 ? 128 : 255
  return [r * 0.8, g * 0.8, b * 0.8, alpha]
})
const sources = palette.map((color, i) => image('source-' + i, () => color)).reverse()

async function open(page: Page) {
  await page.goto('/')
  await enterEditor(page)
  await button(page, '照片马赛克').click()
  const dialog = page.getByRole('dialog', { name: '照片马赛克' })
  await expect(dialog).toBeVisible()
  const action = (name: string) => dialog.getByRole('button', { name, exact: true })
  const set = (name: string, value: number) =>
    dialog.getByRole('spinbutton', { name, exact: true }).fill(String(value))
  const preview = dialog.getByAltText('照片马赛克预览')
  const generate = action('生成预览')
  const save = action('导出 PNG')
  const error = dialog.getByRole('alert')
  const choose = async (name: string, files: typeof sources) => {
    const picker = page.waitForEvent('filechooser')
    await action(name).click()
    await (await picker).setFiles(files)
  }
  await expect(generate).toBeDisabled()
  await choose('选择目标图片', [target])
  await expect(generate).toBeDisabled()
  await choose('导入照片', sources)
  await expect(generate).toBeEnabled()
  await set('密度', 4)
  await expect(save).toBeDisabled()
  return { dialog, action, set, preview, generate, save, error, choose }
}

test('四色源图按目标配色，预览与独立 PNG 保留像素级透明蒙版', async ({ page }) => {
  const { dialog, action, preview, generate, save, set } = await open(page)
  await set('输出长边', 2048)
  await generate.click()
  await expect(preview).toBeVisible()
  const pixels = await preview.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return {
      width: c.width,
      height: c.height,
      values: [
        [1, 1],
        [7, 1],
        [1, 7],
        [7, 7],
        [3, 3],
        [5, 3],
      ].map(([x, y]) => [...ctx.getImageData((x * c.width) / 8, (y * c.height) / 8, 1, 1).data]),
    }
  })
  const semi = [0, 255, 0, 128]
  expect(pixels).toEqual({ width: 768, height: 768, values: [...palette, clear, semi] })
  const next = page.waitForEvent('download')
  await save.click()
  const file = await next
  expect(file.suggestedFilename()).toMatch(/\.png$/i)
  const { width, height, data } = PNG.sync.read(await readFile(await file.path()))
  expect([width, height]).toEqual([2048, 2048])
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const i = 4 * ((row * 512 + 256) * width + col * 512 + 256)
      const color = palette[Number(col >= 2) + 2 * Number(row >= 2)]
      const expected = row === 1 && col === 1 ? clear : row === 1 && col === 2 ? semi : color
      expect([...data.subarray(i, i + 4)]).toEqual(expected)
    }
  }
  await action('关闭').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await button(page, '照片马赛克').click()
  await expect(generate).toBeDisabled()
  await expect(preview).toHaveCount(0)
})

test('不足与超限均禁止导出，修正后可预览，形状和透明度变化会使旧结果失效', async ({ page }) => {
  const { dialog, set, generate, save, error, preview, choose, action } = await open(page)
  await set('密度', 129)
  await expect(generate).toBeDisabled()
  await expect(error).toContainText('128')
  await set('密度', 4)
  await set('输出长边', 16384)
  await generate.click()
  await expect(save).toBeEnabled()
  await expect(preview).toHaveJSProperty('naturalWidth', 768)
  await set('输出长边', 256)
  await set('每张使用上限', 1)
  await generate.click()
  await expect(error).toContainText('照片数量不足')
  await expect(save).toBeDisabled()
  await set('每张使用上限', 4)
  await generate.click()
  await expect(save).toBeEnabled()
  await choose('选择目标图片', sources.slice(0, 2))
  await expect(error).toContainText('一张目标图片')
  await expect(save).toBeEnabled()
  await dialog.getByLabel('目标形状').selectOption('circle')
  await expect(save).toBeDisabled()
  await expect(preview).toHaveCount(0)
  await set('不透明度', 50)
  await generate.click()
  await expect(save).toBeEnabled()
  const alpha = await preview.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return [
      [5, 5],
      [160, 96],
      [160, 160],
    ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
  })
  expect(alpha[0]).toBe(0)
  expect(alpha[1]).toBe(64)
  expect([127, 128]).toContain(alpha[2])
  await action('清空照片').click()
  await expect(save).toBeDisabled()
  await expect(generate).toBeDisabled()
})

test('追加照片后按全部照片的序号定位坏图，清空重选后可继续', async ({ page }) => {
  const { action, choose, dialog, error, generate, preview, save } = await open(page)
  await generate.click()
  await expect(save).toBeEnabled()
  const invalid = { ...sources[1], name: '破损照片.png', buffer: Buffer.from('broken') }
  await choose('导入照片', [sources[0], invalid, sources[2]])
  await expect(dialog).toContainText('已导入 7 张')
  await expect(preview).toHaveCount(0)
  await generate.click()
  await expect(error).toContainText('第 6 张照片「破损照片.png」读取失败')
  await expect(save).toBeDisabled()
  await action('清空照片').click()
  await choose('导入照片', sources)
  await generate.click()
  await expect(save).toBeEnabled()
  await expect(error).toHaveCount(0)
})

test('读取第二张时取消导入，保留上次预览，不发布半批照片或继续读取', async ({ page }) => {
  const { action, dialog, generate, preview, save } = await open(page)
  await generate.click()
  await expect(save).toBeEnabled()
  const original = await preview.getAttribute('src')
  // Hold exactly one IPC response so the assertions do not depend on disk speed.
  const batch = await page.evaluateHandle(() => {
    const reads: string[] = []
    let resume!: () => void
    const pending = new Promise<void>((resolve) => {
      resume = resolve
    })
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(command: string, { path }: { path: string }) {
          if (command === 'plugin:dialog|open') return ['1.png', '2.png', '3.png']
          if (command === 'plugin:fs|stat') return { isFile: true, size: 1 }
          if (command !== 'plugin:fs|read_file') throw Error(command)
          reads.push(path)
          if (path === '2.png') await pending
          return [1]
        },
      },
    })
    return { reads, resume }
  })
  await action('导入照片').click()
  await expect.poll(() => batch.evaluate(({ reads }) => reads)).toEqual(['1.png', '2.png'])
  await action('取消').click()
  await batch.evaluate(({ resume }) => resume())
  await expect(dialog.getByRole('status')).toContainText('已取消导入')
  await expect(dialog).toContainText('已导入 4 张')
  await expect(preview).toHaveAttribute('src', original!)
  await expect(save).toBeEnabled()
  expect(await batch.evaluate(({ reads }) => reads)).toEqual(['1.png', '2.png'])
})

test('原生保存期间阻止关闭、Esc 和二次导出，取消保存后可重试', async ({ page }) => {
  const { action, dialog, generate, save, set } = await open(page)
  await set('输出长边', 256)
  await generate.click()
  await expect(save).toBeEnabled()
  const writer = await page.evaluateHandle(() => {
    let finish!: (success: boolean) => void
    const saving = new Promise<boolean>((resolve) => {
      finish = resolve
    })
    const commands: string[] = []
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(command: string) {
          commands.push(command)
          return commands.length === 1 ? saving : true
        },
      },
    })
    return { commands, finish }
  })
  await save.click()
  await expect.poll(() => writer.evaluate(({ commands }) => commands)).toEqual(['save_png'])
  await expect(action('关闭')).toBeDisabled()
  await expect(action('取消')).toHaveCount(0)
  await expect(save).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await writer.evaluate(({ finish }) => finish(false))
  await expect(dialog.getByRole('status')).toContainText('已取消保存')
  await save.click()
  await expect(dialog.getByRole('status')).toContainText('已保存 PNG')
  expect(await writer.evaluate(({ commands }) => commands)).toEqual(['save_png', 'save_png'])
  await action('关闭').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
})

test('绘制中途取消后原文件可重试，128 列无缝导出 4096 × 2048', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/mosaic/render.ts'
    const { renderMosaic } = (await import(path)) as typeof import('../src/mosaic/render')
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 64
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#123456'
    ctx.fillRect(0, 0, c.width, c.height)
    const png = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(Error('PNG')))),
    )
    const file = new File([png], 'wide.png', { type: 'image/png' })
    const options = {
      shape: 'rect',
      columns: 128,
      strength: 100,
      maxUses: 0,
      opacity: 100,
      size: 4096,
    } as const
    const stop = new AbortController()
    let error = ''
    try {
      await renderMosaic(file, [file], options, true, stop.signal, (message) => {
        if (message.startsWith('绘制照片 256 ')) stop.abort()
      })
    } catch (e) {
      if (!(e instanceof DOMException)) throw e
      error = e.name
    }
    const blob = await renderMosaic(
      file,
      [file],
      options,
      false,
      new AbortController().signal,
      () => {},
    )
    const bitmap = await createImageBitmap(blob)
    try {
      const { width, height } = bitmap
      // Probe the four-way tile junction and the final output pixel at native scale.
      ctx.drawImage(bitmap, width / 2 - 1, height / 2 - 1, 2, 2, 0, 0, 2, 2)
      ctx.drawImage(bitmap, width - 1, height - 1, 1, 1, 2, 0, 1, 1)
      return {
        error,
        width,
        height,
        pixels: [
          [0, 0],
          [0, 1],
          [1, 0],
          [1, 1],
          [2, 0],
        ].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]),
      }
    } finally {
      bitmap.close()
    }
  })
  expect(result).toEqual({
    error: 'AbortError',
    width: 4096,
    height: 2048,
    pixels: Array.from({ length: 5 }, () => [18, 52, 86, 255]),
  })
})
