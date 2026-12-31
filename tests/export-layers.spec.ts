import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { assetContentId } from '../src/assets/fileInfo'
import type { Layer } from '../src/model'
import { packProject } from '../src/project/pack'
import { openArchive } from './budget-project'
import { button, clear, download, field, green, settings } from './png-helpers'

const cover = [17, 34, 51, 255]
const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })

function centerPixel(bytes: number[]) {
  const image = PNG.sync.read(Buffer.from(bytes))
  expect([image.width, image.height]).toEqual([120, 40])
  const offset = (20 * 120 + 60) * 4
  return Array.from(image.data.subarray(offset, offset + 4))
}

async function photos(page: Page, hidden = false) {
  // Both layers share a source and a name. Only the second layer has a cover.
  const image = new PNG({ width: 120, height: 40 })
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 120; x++)
      image.data.set(x < 40 ? red : x >= 80 ? blue : green, (y * 120 + x) * 4)
  const file = new File([Uint8Array.from(PNG.sync.write(image))], '原件.png', { type: 'image/png' })
  const assetId = await assetContentId(await file.arrayBuffer())
  const first: Layer = {
    id: 'a',
    name: '同名',
    visible: true,
    opacity: 1,
    rotation: 0,
    assetId,
    x: 80,
    y: 80,
    width: 120,
    height: 40,
  }
  const second: Layer = {
    ...first,
    id: 'b',
    x: 240,
    redactions: [
      {
        id: 'cover',
        color: '#112233',
        kind: 'rect',
        effect: 'solid',
        strength: 16,
        brushSize: 40,
        rect: { x: 0.45, y: 0.25, width: 0.1, height: 0.5 },
        layerState: hidden ? { hidden: true } : undefined,
      },
    ],
  }
  const bytes = await packProject({
    project: { version: 2, width: 320, height: 160, layers: [first, second] },
    files: [{ id: assetId, file }],
  })
  await openArchive(page, bytes, 2)
  await page.keyboard.press('Control+a')
  await expect(page.locator('[data-layer][data-active=true]')).toHaveCount(2)
}

async function menu(page: Page) {
  await page.locator('[data-layer] .ps-name').first().click({ button: 'right' })
  await expect(page.getByRole('menu', { name: '图层操作' })).toBeVisible()
}

// Replace only the native picker / writer. Decode the actual encoded files in Node.
async function capture(page: Page, failSecond = false) {
  return page.evaluateHandle((failSecond) => {
    const result = {
      grants: [] as number[],
      revoked: [] as string[],
      writes: [] as { token: string; name: string; bytes: number[] }[],
    }
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(
          command: string,
          args: Uint8Array & { count: number; token: string },
          options: { headers: Record<string, string> },
        ) {
          if (command === 'begin_layer_export') {
            result.grants.push(args.count)
            return ['batch', '测试目录']
          }
          if (command === 'end_layer_export') {
            result.revoked.push(args.token)
            return
          }
          if (command !== 'write_layer_png') throw Error(command)
          const headers = new Headers(options.headers)
          result.writes.push({
            token: headers.get('x-export-token')!,
            name: decodeURIComponent(headers.get('x-layer-name')!),
            bytes: Array.from(args),
          })
          if (failSecond && result.writes.length === 2) throw Error('目标磁盘已满')
        },
      },
    })
    return result
  }, failSecond)
}

test('6C 右键合并保留相对位置，分别导出同名原尺寸图层，忽略上次区域', async ({ page }) => {
  await photos(page)
  await settings(page)
  await button(page, '指定区域').click()
  await field(page, '区域宽度').fill('10')
  await download(page, 10, 160)
  await menu(page)
  const { at } = await download(page, 280, 40, () => item(page, '合并导出 PNG').click())
  expect(at(1, 20)).toEqual(red)
  expect(at(60, 20)).toEqual(green)
  expect(at(140, 20)).toEqual(clear)
  expect(at(220, 20)).toEqual(cover)
  expect(at(279, 20)).toEqual(blue)
  const output = await capture(page)
  await menu(page)
  await item(page, '分别导出 PNG').click()
  await expect(page.locator('.operation')).toHaveCount(0)
  const { grants, writes } = await output.jsonValue()
  expect(grants).toEqual([2])
  expect(writes.map(({ token, name }) => [token, name])).toEqual([
    ['batch', '同名'],
    ['batch', '同名'],
  ])
  expect(writes.map(({ bytes }) => centerPixel(bytes))).toEqual([green, cover])
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})

test('6C 第 2 张失败保留已写数量并撤回授权', async ({ page }) => {
  await photos(page)
  const output = await capture(page, true)
  await menu(page)
  await item(page, '分别导出 PNG').click()
  await expect(page.locator('.notice')).toContainText('已保存 1/2')
  await expect(page.locator('.notice')).toContainText('目标磁盘已满')
  expect((await output.jsonValue()).revoked).toEqual(['batch'])
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
})

test('6C 取消目录选择不编码也不写入，下次可以重新请求', async ({ page }) => {
  await photos(page)
  const activity = await page.evaluateHandle(() => {
    const activity = { commands: [] as string[], png: 0 }
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (type === 'image/png') activity.png++
      return encode.call(this, callback, type, quality)
    }
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(command: string) {
          activity.commands.push(command)
          return null
        },
      },
    })
    return activity
  })
  for (let i = 0; i < 2; i++) {
    await menu(page)
    await item(page, '分别导出 PNG').click()
    await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  }
  expect(await activity.jsonValue()).toEqual({
    commands: ['begin_layer_export', 'begin_layer_export'],
    png: 0,
  })
})

test('6C 末张存在隐藏打码时合并和分层均在保存前拦截', async ({ page }) => {
  await photos(page, true)
  const output = await capture(page)
  for (const action of ['合并导出 PNG', '分别导出 PNG']) {
    await menu(page)
    await item(page, action).click()
    await expect(page.locator('.notice')).toContainText('隐藏的打码层')
  }
  expect(await output.jsonValue()).toEqual({ grants: [], revoked: [], writes: [] })
})

test('6C 预设整体保留纯色背景，子图仅输出已裁剪窗口、透明度和打码', async ({ page }) => {
  await photos(page)
  await button(page, '快速拼图').click()
  await page.getByRole('dialog').getByRole('button', { name: '左右等分' }).click()
  await button(page, '纯色').click()
  await button(page, '应用预设').click()
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await menu(page)
  const parent = await download(page, 320, 160, () => item(page, '导出图层 PNG').click())
  expect(parent.at(80, 80)).toEqual([127, 255, 127, 255])
  expect(parent.at(240, 80)).toEqual(cover)
  await button(page, '编辑子图 2 · 同名').click({ button: 'right' })
  const child = await download(page, 160, 160, () => item(page, '导出子图 PNG').click())
  // A 3:1 photo filling a square must lose both opaque outer bands.
  expect(child.at(12, 80)).toEqual(green)
  expect(child.at(80, 80)).toEqual(cover)
  expect(child.at(148, 80)).toEqual(green)
  await expect(button(page, '编辑预设')).toBeVisible()
})

test('6C 浏览器 OPFS 实写跳过已有目录和文件，两个同名图层分别编号', async ({ page }) => {
  await photos(page)
  // Only substitute the picker. The browser owns this isolated filesystem,
  // including collision errors, writable streams and the resulting PNG files.
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const existing = await root.getDirectoryHandle('Pixel Studio 图层', { create: true })
    for (const [dir, name] of [
      [existing, '同名.png'],
      [root, 'Pixel Studio 图层 (2)'],
    ] as const) {
      const handle = await dir.getFileHandle(name, { create: true })
      const stream = await handle.createWritable()
      await stream.write('保留')
      await stream.close()
    }
    Object.assign(window, {
      async showDirectoryPicker({ mode }: { mode: string }) {
        if (mode !== 'readwrite') throw Error('未请求读写授权')
        return root
      },
    })
  })
  await menu(page)
  await item(page, '分别导出 PNG').click()
  await expect(page.locator('.notice')).toContainText('Pixel Studio 图层 (3)')
  const { original, conflict, files } = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const old = await root.getDirectoryHandle('Pixel Studio 图层')
    const folder = await root.getDirectoryHandle('Pixel Studio 图层 (3)')
    async function read(dir: FileSystemDirectoryHandle, name: string) {
      return (await dir.getFileHandle(name)).getFile()
    }
    const files = []
    for (const name of ['同名.png', '同名 (2).png']) {
      const file = await read(folder, name)
      files.push(Array.from(new Uint8Array(await file.arrayBuffer())))
    }
    return {
      original: await (await read(old, '同名.png')).text(),
      conflict: await (await read(root, 'Pixel Studio 图层 (2)')).text(),
      files,
    }
  })
  expect([original, conflict]).toEqual(['保留', '保留'])
  expect(files.map(centerPixel)).toEqual([green, cover])
})

test('6C 同源并发分层写入同一目录时各自新建文件夹', async ({ page }) => {
  await photos(page)
  const folders = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    Object.assign(window, { showDirectoryPicker: async () => root })
    const path = '/src/native/browserLayers.ts'
    const { saveBrowserLayers }: typeof import('../src/native/browserLayers') = await import(path)
    const canvas = document.createElement('canvas')
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject())),
    )
    const write = () => saveBrowserLayers(['图层'], async () => blob)
    const names = await Promise.all([write(), write()])
    for (const name of names) {
      const dir = await root.getDirectoryHandle(name!)
      const file = await (await dir.getFileHandle('图层.png')).getFile()
      if (file.size !== blob.size) throw Error('写入长度不符')
    }
    return names
  })
  expect(folders.sort()).toEqual(['Pixel Studio 图层', 'Pixel Studio 图层 (2)'])
})

test('取消分别导出后只保留已写文件并撤回授权', async ({ page }) => {
  await photos(page)
  const writes = await page.evaluateHandle(() => {
    const calls: string[] = []
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(command: string) {
          calls.push(command)
          if (command === 'begin_layer_export') return ['batch', '测试目录']
          if (command === 'write_layer_png')
            await new Promise<void>((resolve) =>
              window.addEventListener('resume', () => resolve(), { once: true }),
            )
        },
      },
    })
    return calls
  })
  await menu(page)
  await item(page, '分别导出 PNG').click()
  await expect.poll(() => writes.jsonValue()).toContain('write_layer_png')
  await button(page, '取消任务').click()
  await page.evaluate(() => window.dispatchEvent(new Event('resume')))
  await expect(page.locator('.notice')).toContainText('已取消，已保存 1/2')
  expect(await writes.jsonValue()).toEqual([
    'begin_layer_export',
    'write_layer_png',
    'end_layer_export',
  ])
})

test('取消批量导入不留下部分图层或历史', async ({ page }) => {
  await photos(page)
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      HTMLImageElement.prototype.decode = decode
      await new Promise<void>((resolve) =>
        window.addEventListener('resume', () => resolve(), { once: true }),
      )
      return decode.call(this)
    }
  })
  const picker = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  const buffer = PNG.sync.write(new PNG({ width: 72, height: 50 }))
  await (
    await picker
  ).setFiles(['a.png', 'b.png'].map((name) => ({ name, mimeType: 'image/png', buffer })))
  await page.waitForFunction(() =>
    HTMLImageElement.prototype.decode.toString().includes('[native code]'),
  )
  await button(page, '取消任务').click()
  await page.evaluate(() => window.dispatchEvent(new Event('resume')))
  await expect(page.locator('.notice')).toContainText('本批导入已取消')
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})

test('浏览器写入中断不会误报为用户取消', async ({ page }) => {
  await photos(page)
  const message = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    Object.assign(window, { showDirectoryPicker: async () => root })
    const path = '/src/native/browserLayers.ts'
    const { saveBrowserLayers }: typeof import('../src/native/browserLayers') = await import(path)
    FileSystemFileHandle.prototype.createWritable = async () => {
      throw new DOMException('磁盘中断', 'AbortError')
    }
    return saveBrowserLayers(
      ['图层'],
      async () => new Blob(['test']),
      new AbortController().signal,
    ).catch(String)
  })
  expect(message).toContain('导出失败')
  expect(message).toContain('磁盘中断')
})
