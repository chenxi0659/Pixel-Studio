import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { PresetWindow, ProjectV2, ProjectV3 } from '../src/model'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { snapshot } from './draft-record'
import { button, field, number } from './png-helpers'

function source(name: string, blue: number) {
  const png = new PNG({ width: 16, height: 16 })
  png.data.fill(Buffer.from([24, 45, blue, 255]))
  const bytes = PNG.sync.write(png)
  const id = createHash('sha256').update(bytes).digest('hex')
  return { bytes, meta: { name, id, size: bytes.length, mime: 'image/png' } }
}

const photo = source('子图.png', 130)
const background = source('背景.png', 209)
const picture: PresetWindow['image'] = {
  id: 'first',
  name: '照片',
  assetId: photo.meta.id,
  x: 32,
  y: 32,
  width: 64,
  height: 64,
  opacity: 1,
  visible: true,
  rotation: 0,
}
const region = {
  id: 'r',
  kind: 'rect',
  effect: 'solid',
  color: '#333333',
  strength: 10,
  brushSize: 40,
  rect: { x: 0.25, y: 0, width: 0.25, height: 0.5 },
} as const
const preset: ProjectV3 = {
  version: 3,
  width: 320,
  height: 160,
  layers: [
    {
      id: 'parent',
      name: '双窗',
      x: 105,
      y: 56,
      width: 198,
      height: 96,
      rotation: 0,
      visible: true,
      opacity: 0.9,
      preset: {
        x: 6,
        y: 8,
        scale: 1.5,
        backgroundFrame: { left: 0, top: 0, right: 148, bottom: 80 },
        background: {
          kind: 'image',
          image: {
            ...picture,
            id: 'bg',
            assetId: background.meta.id,
            x: 74,
            y: 40,
            width: 148,
            height: 148,
            redactions: [{ ...region, layerState: { locked: true } }],
          },
        },
        windows: [
          {
            id: 'left',
            frame: { left: 0, top: 0, right: 64, bottom: 64 },
            image: { ...picture, redactions: [{ ...region, layerState: { hidden: true } }] },
          },
          {
            id: 'right',
            frame: { left: 68, top: 0, right: 132, bottom: 64 },
            image: {
              ...picture,
              id: 'second',
              x: 100,
              flipX: true,
              rotation: -20,
              innerZoom: 1.25,
              mask: 'ellipse',
            },
          },
        ],
      },
    },
  ],
}
const ordinary: ProjectV2 = { version: 2, width: 320, height: 160, layers: [picture] }
const original = { ...photo, meta: { ...photo.meta, name: '当前项目的原图.png' } }

// Construct both archives without the production manifest writer. The existing V2
// document uses the same pixels as the V3 windows, under a different file name.
function makeArchive(project: ProjectV2 | ProjectV3) {
  const files = project.version === 3 ? [background, photo] : [original]
  const manifest = {
    format: 'pixel-studio',
    formatVersion: project.version,
    ...(project.version === 3 && { redactionLayers: 1 }),
    project,
    assets: files.map(({ meta }) => meta),
  }
  const entries = new Map(files.map(({ meta, bytes }) => ['assets/' + meta.id, bytes]))
  entries.set('project.json', Buffer.from(JSON.stringify(manifest)))
  return encodeArchive(entries)
}

const refused = '暂不支持编辑多图预设项目，请保留原件'
const idle = (page: Page) => expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')

async function decodeCount(page: Page) {
  const count = await page.evaluateHandle(() => {
    const state = { calls: 0 }
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = function () {
      state.calls++
      return decode.call(this)
    }
    return state
  })
  return () => count.evaluate((state) => state.calls)
}

test('3C Worker 写入 V3 草稿，重新解码后两份原图、姿态与打码逐项保留', async ({ page }) => {
  await page.route('**/preset-storage', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto('/preset-storage')
  const calls = await decodeCount(page)
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  const bytes = [...makeArchive(preset)]
  const result = await page.evaluate(async (bytes) => {
    const load = (path: string) => import(path)
    const { prepareProject, encodeProject }: typeof import('../src/project') =
      await load('/src/project/index.ts')
    const { createAutosave }: typeof import('../src/project/autosave') = await load(
      '/src/project/autosave.ts',
    )
    const { readDraft }: typeof import('../src/project/draftStorage') = await load(
      '/src/project/draftStorage.ts',
    )
    const { collect }: typeof import('../src/assets') = await load('/src/assets/index.ts')
    const first = await prepareProject(Uint8Array.from(bytes))
    first.publishAssets()
    const status: string[] = []
    const writer = createAutosave((event) => status.push(event.kind))
    writer.update(first.project, '双窗.pixproj')
    writer.flush()
    if (!(await writer.settled())) throw Error('未能写入预设草稿')
    collect(new Set())
    const draft = await readDraft()
    if (!draft || draft === 'invalid') throw Error('未读到草稿')
    const reopened = await prepareProject(new Uint8Array(await draft.blob.arrayBuffer()))
    reopened.publishAssets()
    return {
      status,
      project: reopened.project,
      saved: [...(await encodeProject(reopened.project))],
    }
  }, bytes)
  expect(workers.filter((url) => url.includes('draft.worker.ts'))).toHaveLength(1)
  expect(await calls()).toBe(4)
  expect(result.status).toEqual(['pending', 'saving', 'saved'])
  expect(result.project).toEqual(preset)
  // Handwritten metadata may use a different key order; compare decoded records
  // and exact PNG bytes. The two production writers must agree byte for byte.
  const saved = decodeArchive(Uint8Array.from(result.saved))
  expect(saved.size).toBe(3)
  expect(JSON.parse(new TextDecoder().decode(saved.get('project.json')))).toEqual({
    format: 'pixel-studio',
    formatVersion: 3,
    redactionLayers: 1,
    project: preset,
    assets: [background.meta, photo.meta],
  })
  for (const { meta, bytes: png } of [photo, background])
    expect(saved.get('assets/' + meta.id)).toEqual(Uint8Array.from(png))
  expect(await snapshot(page)).toEqual({
    version: 2,
    name: '双窗.pixproj',
    savedAt: expect.any(Number),
    blob: result.saved,
  })
})

test('3C 拒绝恢复 V3 后可保留草稿，新编辑不覆盖原记录', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await idle(page)
  const record = {
    version: 2 as const,
    savedAt: Date.now(),
    name: '双窗.pixproj',
    blob: [...makeArchive(preset)],
  }
  await snapshot(page, record)
  await page.reload()
  const calls = await decodeCount(page)
  await button(page, '恢复草稿').click()
  await expect(page.getByRole('dialog')).toContainText(refused)
  expect(await calls()).toBe(0)
  expect(await snapshot(page)).toEqual(record)
  await button(page, '保留草稿').click()
  await idle(page)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await number(page, '画布宽度', 768)
  await page.clock.fastForward(11000)
  expect(await snapshot(page)).toEqual(record)
})

function response(token: string, project: ProjectV2 | ProjectV3) {
  const header = Buffer.from(JSON.stringify({ name: token + '.pixproj', token }))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  return [...size, ...header, ...makeArchive(project)]
}

test('3C 拒绝打开 V3 后保留原授权、同源文件名、选择、历史与草稿', async ({ page }) => {
  await page.goto('/')
  await idle(page)
  const calls = await decodeCount(page)
  // Only the native file dialog/IPC is replaced. Exercise the real open and save commands.
  const native = await page.evaluateHandle(
    (files) => {
      const state = {
        activated: [] as string[],
        writes: [] as { token?: string; bytes: number[] }[],
      }
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          async invoke(
            command: string,
            args: Uint8Array | ArrayBuffer | { token: string },
            options?: { headers: Record<string, string> },
          ) {
            if (command === 'open_project') return Uint8Array.from(files.shift()!).buffer
            if (command === 'activate_project' && 'token' in args) {
              state.activated.push(args.token)
              return
            }
            if (command === 'save_project' && !('token' in args)) {
              const token = options?.headers['x-pixel-project-token']
              state.writes.push({ token, bytes: [...new Uint8Array(args)] })
              return { name: token + '.pixproj', token }
            }
            throw Error(command)
          },
        },
      })
      return state
    },
    [response('active', ordinary), response('candidate', preset)],
  )
  await page.keyboard.press('Control+o')
  const row = page.locator('[data-layer=first]')
  await row.locator('.ps-name').click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.draft-status')).toContainText('草稿已保存', { timeout: 10000 })
  const previous = await snapshot(page)
  expect(previous?.name).toBe('active.pixproj')
  expect(await calls()).toBe(1)
  page.once('dialog', (dialog) => dialog.accept())
  await page.keyboard.press('Control+o')
  await expect(page.locator('.notice')).toContainText(refused)
  await idle(page)
  expect(await calls()).toBe(1)
  expect(await native.jsonValue()).toEqual({ activated: ['active'], writes: [] })
  expect(await snapshot(page)).toEqual(previous)
  await expect(page.locator('.ps-project bdi')).toHaveText('active.pixproj')
  await expect(row).toHaveAttribute('data-active', 'true')
  await expect(field(page, '位置 X')).toHaveValue('33')
  await page.keyboard.press('Control+y')
  await expect(field(page, '位置 X')).toHaveValue('34')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('项目已保存')
  const { writes } = await native.jsonValue()
  expect(writes).toEqual([{ token: 'active', bytes: previous!.blob }])
  const saved = decodeArchive(Uint8Array.from(writes[0].bytes))
  expect(JSON.parse(new TextDecoder().decode(saved.get('project.json')))).toMatchObject({
    formatVersion: 2,
    assets: [original.meta],
    project: { ...ordinary, layers: [{ ...picture, x: 33 }] },
  })
})
