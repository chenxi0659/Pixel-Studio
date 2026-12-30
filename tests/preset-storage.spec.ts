import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { PresetWindow, Project, ProjectV2, ProjectV3 } from '../src/model'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { snapshot } from './draft-record'
import { openArchive } from './budget-project'
import { enterEditor } from './enterEditor'
import { button, download, field, number } from './png-helpers'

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
// The parent illegally reuses the first nested image's ID. ZIP, PNGs and versions are valid.
const invalid: ProjectV3 = { ...preset, layers: [{ ...preset.layers[0], id: picture.id }] }

// Construct both archives without the production manifest writer. The existing V2
// document uses the same pixels as the V3 windows, under a different file name.
function makeArchive(project: Project) {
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

const refused = '项目包含无效或重复图层'
const idle = (page: Page) => expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })
const projectName = (page: Page) => page.locator('.ps-project bdi')

async function startBoth(page: Page) {
  await page.clock.install()
  await page.addInitScript(() => localStorage.setItem('pixel-studio:autosave-mode', 'both'))
  await page.goto('/')
  await enterEditor(page)
  await idle(page)
}

async function savedDraft(page: Page, token: string, project: Project, paired: boolean) {
  await page.clock.fastForward(2000)
  await expect(page.locator('.draft-status')).toHaveAttribute(
    'data-kind',
    paired ? 'project' : 'saved',
  )
  await expect(dirty(page)).toHaveCount(paired ? 0 : 1)
  const record = await snapshot(page)
  expect(record).toMatchObject({ name: token + '.pixproj', version: 2 })
  const entries = decodeArchive(Uint8Array.from(record!.blob))
  expect(JSON.parse(new TextDecoder().decode(entries.get('project.json')))).toMatchObject({
    formatVersion: project.version,
    ...(project.version === 3 && { redactionLayers: 1 }),
    project,
  })
  return record!.blob
}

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

async function seedDraft(page: Page, project: ProjectV3) {
  await startBoth(page)
  const record = {
    version: 2 as const,
    savedAt: Date.now(),
    name: '双窗.pixproj',
    blob: [...makeArchive(project)],
  }
  await snapshot(page, record)
  await page.reload()
  await expect(button(page, '恢复草稿')).toBeVisible()
  return record
}

test('3E 非法 V3 恢复失败后可保留草稿，新编辑不覆盖原记录', async ({ page }) => {
  const record = await seedDraft(page, invalid)
  const calls = await decodeCount(page)
  await button(page, '恢复草稿').click()
  await expect(page.getByRole('dialog')).toContainText(refused)
  expect(await calls()).toBe(0)
  expect(await snapshot(page)).toEqual(record)
  await button(page, '保留草稿').click()
  await enterEditor(page)
  await idle(page)
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await number(page, '画布宽度', 768)
  await page.clock.fastForward(11000)
  expect(await snapshot(page)).toEqual(record)
})

function response(token: string, project: Project) {
  const header = Buffer.from(JSON.stringify({ name: token + '.pixproj', token }))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  return [...size, ...header, ...makeArchive(project)]
}

// Replace only native project IPC. Record every attempted write, even a cancelled Save As.
async function desktop(page: Page, files: number[][], choices: (string | null)[] = []) {
  return page.evaluateHandle(
    ({ files, choices }) => {
      const state = {
        activated: [] as { token: string; writable: boolean }[],
        writes: [] as { command: string; token: string | null; bytes: number[] }[],
      }
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          async invoke(
            command: string,
            args: Uint8Array | ArrayBuffer | { token: string; writable: boolean },
            options?: { headers: Record<string, string> },
          ) {
            if (command === 'enable_image_drop') return
            if (command === 'open_project') return Uint8Array.from(files.shift()!).buffer
            if (command === 'activate_project' && 'token' in args) {
              state.activated.push(args)
              return
            }
            if (
              (command === 'save_project' || command === 'autosave_project') &&
              !('token' in args)
            ) {
              const token = options?.headers['x-pixel-project-token'] ?? null
              state.writes.push({ command, token, bytes: [...new Uint8Array(args)] })
              if (command === 'autosave_project') return
              const selected = token ?? choices.shift()
              if (selected === undefined) throw Error('意外的另存为请求')
              return selected && { name: selected + '.pixproj', token: selected }
            }
            throw Error(command)
          },
        },
      })
      return state
    },
    { files, choices },
  )
}

const manual = (token: string | null, bytes: number[]) => ({
  command: 'save_project',
  token,
  bytes,
})
const auto = (token: string, bytes: number[]) => ({ command: 'autosave_project', token, bytes })

test('3E 拒绝非法 V3 后保留原授权、同源文件名、选择、历史与草稿', async ({ page }) => {
  await page.goto('/')
  await enterEditor(page)
  await idle(page)
  const calls = await decodeCount(page)
  const native = await desktop(page, [response('active', ordinary), response('candidate', invalid)])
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
  expect(await native.jsonValue()).toEqual({
    activated: [{ token: 'active', writable: true }],
    writes: [],
  })
  expect(await snapshot(page)).toEqual(previous)
  await expect(projectName(page)).toHaveText('active.pixproj')
  await expect(row).toHaveAttribute('data-active', 'true')
  await expect(field(page, '位置 X')).toHaveValue('33')
  await page.keyboard.press('Control+y')
  await expect(field(page, '位置 X')).toHaveValue('34')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('项目已保存')
  const { writes } = await native.jsonValue()
  expect(writes).toEqual([manual('active', previous!.blob)])
  const saved = decodeArchive(Uint8Array.from(writes[0].bytes))
  expect(JSON.parse(new TextDecoder().decode(saved.get('project.json')))).toMatchObject({
    formatVersion: 2,
    assets: [original.meta],
    project: { ...ordinary, layers: [{ ...picture, x: 33 }] },
  })
})

const movedParent = {
  ...preset.layers[0],
  x: 106,
  preset: { ...preset.layers[0].preset!, x: 7 },
}
const moved = { ...preset, layers: [movedParent] }

async function open(page: Page, token: string) {
  await page.keyboard.press('Control+o')
  await expect(projectName(page)).toHaveText(token + '.pixproj')
  await idle(page)
  await expect(dirty(page)).toHaveCount(0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
}

async function save(page: Page, token: string) {
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('项目已保存')
  await idle(page)
  await expect(projectName(page)).toHaveText(token + '.pixproj')
  await expect(dirty(page)).toHaveCount(0)
  expect(await snapshot(page)).toBeNull()
}

test('3F 窄窗跨页加入普通图，返回选图保留选择，按层序分配', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 620 })
  const project = structuredClone(preset)
  for (let i = 1; i <= 101; i++) {
    project.layers.push({ ...picture, id: `extra${i}`, name: `第${i}张-${'长文件名'.repeat(25)}` })
  }
  await openArchive(page, makeArchive(project), 102)
  await page.locator('[data-layer=parent] .ps-name').click()
  await button(page, '编辑预设').click()
  await button(page, '调整图片数量').click()
  const dialog = page.getByRole('dialog')
  const range = dialog.getByLabel('普通图片编号范围')
  const count = dialog.getByLabel('目标图片数量')
  const photos = dialog.getByRole('checkbox')
  await count.fill('4')
  await expect(photos).toHaveCount(100)
  await range.selectOption('1')
  await expect(photos).toHaveCount(1)
  await photos.first().check()
  await count.fill('3')
  await expect(range).toHaveValue('0')
  await expect(button(page, '选择布局')).toBeDisabled()
  await count.fill('4')
  await range.selectOption('1')
  await photos.first().check()
  await range.selectOption('0')
  await photos.nth(1).check()
  await expect(photos.first()).toBeDisabled()
  await range.selectOption('1')
  await button(page, '选择布局').click()
  await button(page, '返回选图').click()
  await expect(range).toHaveValue('1')
  await expect(photos.first()).toBeChecked()
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await button(page, '选择布局').click()
  await button(page, '四宫格').click()
  const rows = page.locator('[data-preset-window]')
  await expect(rows.nth(2)).toHaveAttribute('data-image-id', 'extra2')
  await expect(rows.nth(3)).toHaveAttribute('data-image-id', 'extra101')
  await button(page, '应用预设').click()
  await expect(page.locator('[data-layer]')).toHaveCount(100)
})

test('重开预设后可一步显示子图和背景打码，撤销恢复拦截，重做导出带遮挡的 PNG', async ({ page }) => {
  const project = structuredClone(preset)
  project.layers[0].opacity = 1
  const { background, windows } = project.layers[0].preset!
  if (background.kind !== 'image') throw Error('测试需要图片背景')
  const cover = { ...region, rect: { x: 0.125, y: 0.125, width: 0.75, height: 0.75 } }
  windows[0].image.redactions = [{ ...cover, color: '#00ff00', layerState: { hidden: true } }]
  background.image.redactions = [
    { ...cover, color: '#ff0000', layerState: { locked: true, hidden: true } },
  ]
  await openArchive(page, makeArchive(project), 1)
  const blocked = async () => {
    await page.keyboard.press('Control+e')
    await expect(page.locator('.notice')).toContainText('隐藏的打码层')
  }
  await blocked()
  await page.locator('[data-layer=parent] .ps-name').click()
  const show = button(page, '显示全部打码层')
  await show.click()
  await expect(show).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(show).toBeVisible()
  await blocked()
  await page.keyboard.press('Control+y')
  const { at } = await download(page, 320, 160, () => page.keyboard.press('Control+e'))
  // Left picture and the uncovered 6px gap over the background, both shielded.
  expect(at(54, 56)).toEqual([0, 255, 0, 255])
  expect(at(105, 60)).toEqual([255, 0, 0, 255])
})

test('所有子图都不可编辑时给出原因，仍能从父层恢复打码', async ({ page }) => {
  const project = structuredClone(preset)
  const { windows } = project.layers[0].preset!
  windows[0].image.locked = true
  windows[1].image.visible = false
  await openArchive(page, makeArchive(project), 1)
  await page.locator('[data-layer=parent] .ps-name').click()
  await expect(button(page, '编辑预设')).toBeDisabled()
  await expect(page.getByText('所有子图均已隐藏或锁定，无法编辑预设。')).toBeVisible()
  await button(page, '显示全部打码层').click()
  await expect(button(page, '编辑预设')).toBeDisabled()
  await expect(button(page, '显示全部打码层')).toHaveCount(0)
})

test('切到无隐藏打码的子图时仍能从图片属性恢复背景打码', async ({ page }) => {
  const project = structuredClone(preset)
  const { background } = project.layers[0].preset!
  if (background.kind !== 'image') throw Error('测试需要图片背景')
  background.image.redactions = [{ ...region, layerState: { locked: true, hidden: true } }]
  await openArchive(page, makeArchive(project), 1)
  await page.locator('[data-layer=parent] .ps-name').click()
  await button(page, '编辑预设').click()
  await button(page, '图片').click()
  await expect(page.locator('.ps-preset-editor')).toHaveAttribute('data-target', 'image')
  const current = button(page, '显示此图的打码层')
  const all = button(page, '显示全部打码层')
  const readCovers = () =>
    page.evaluate(async () => {
      const modulePath = '/src/core/store.ts'
      const { useEditor } = (await import(
        /* @vite-ignore */ modulePath
      )) as typeof import('../src/core/store')
      const { windows, background } = useEditor.getState().project.layers[0].preset!
      if (background.kind !== 'image') throw Error('测试缺少图片背景')
      return [
        windows[0].image.redactions![0].layerState,
        background.image.redactions![0].layerState,
      ]
    })
  const hidden = { locked: true, hidden: true }
  await expect(all).toBeVisible()
  await current.click()
  await expect(current).toHaveCount(0)
  expect(await readCovers()).toEqual([undefined, hidden])
  await all.click()
  await expect(all).toHaveCount(0)
  expect(await readCovers()).toEqual([undefined, { locked: true }])
  await page.keyboard.press('Control+z')
  expect(await readCovers()).toEqual([undefined, hidden])
  await page.keyboard.press('Control+z')
  expect(await readCovers()).toEqual([{ hidden: true }, hidden])
  await expect(current).toBeVisible()
  await all.click()
  expect(await readCovers()).toEqual([undefined, { locked: true }])
  await page.keyboard.press('Control+z')
  expect(await readCovers()).toEqual([{ hidden: true }, hidden])
  await page.keyboard.press('Control+y')
  expect(await readCovers()).toEqual([undefined, { locked: true }])
})

test('V3 图片背景和打码分别解锁后才可替换，撤销还原两层锁与隐藏状态', async ({ page }) => {
  const project = structuredClone(preset)
  const { background, windows } = project.layers[0].preset!
  if (background.kind !== 'image') throw Error('测试需要图片背景')
  delete windows[0].image.redactions
  background.image.locked = true
  background.image.redactions = [{ ...region, layerState: { locked: true, hidden: true } }]
  await openArchive(page, makeArchive(project), 1)
  await page.locator('[data-layer=parent] .ps-name').click()
  await button(page, '编辑预设').click()
  const transparent = button(page, '透明')
  const solid = button(page, '纯色')
  const source = page.getByLabel('背景图片来源')
  const unlockImage = button(page, '解锁背景图片')
  const unlockCovers = button(page, '解锁背景全部打码层')
  const show = button(page, '显示全部打码层')
  for (const unlock of [unlockImage, unlockCovers]) {
    await expect(transparent).toBeDisabled()
    await expect(solid).toBeDisabled()
    await expect(source).toBeDisabled()
    await unlock.click()
  }
  await expect(show).toBeVisible()
  await expect(solid).toBeEnabled()
  await expect(source).toBeEnabled()
  await transparent.click()
  await expect(show).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(show).toBeVisible()
  await expect(transparent).toBeEnabled()
  await page.keyboard.press('Control+z')
  await expect(unlockCovers).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(unlockImage).toBeVisible()
  await show.click()
  await expect(unlockImage).toBeVisible()
  await unlockImage.click()
  await expect(unlockCovers).toBeVisible()
  await expect(transparent).toBeDisabled()
})

test('3F 背景打码锁阻止删除；解除最后一个预设后沿用 V3 授权，重开只需子图原件', async ({
  page,
}) => {
  await startBoth(page)
  const native = await desktop(page, [response('v3', preset)])
  await open(page, 'v3')
  await page.locator('[data-layer=parent] .ps-name').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('.notice')).toContainText('解锁背景')
  await expect(button(page, '解除预设')).toBeDisabled()
  await button(page, '编辑预设').click()
  await button(page, '解锁背景全部打码层').click()
  await button(page, '退出编辑').click()
  await button(page, '解除预设').click()
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(button(page, '解除预设')).toBeEnabled()
  await page.keyboard.press('Control+y')
  const released: ProjectV3 = {
    version: 3,
    width: 320,
    height: 160,
    layers: [
      {
        ...picture,
        x: 54,
        y: 56,
        width: 96,
        height: 96,
        opacity: 0.9,
        redactions: [{ ...region, layerState: { hidden: true } }],
      },
      {
        ...picture,
        id: 'second',
        x: 156,
        y: 56,
        width: 120,
        height: 120,
        opacity: 0.9,
        flipX: true,
        rotation: -20,
      },
    ],
  }
  const bytes = await savedDraft(page, 'v3', released, true)
  await save(page, 'v3')
  expect((await native.jsonValue()).writes).toEqual([auto('v3', bytes), manual('v3', bytes)])
  const entries = decodeArchive(Uint8Array.from(bytes))
  expect(entries.size).toBe(2)
  expect(entries.get('assets/' + photo.meta.id)).toEqual(Uint8Array.from(photo.bytes))
  await openArchive(page, Uint8Array.from(bytes), 2)
  await page.locator('[data-layer=first] .ps-name').click()
  await expect(page.locator('[data-redaction]')).toHaveCount(1)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
})

test('3F 无可编辑子图也能从父属性逐步解锁背景，保留子图锁和隐藏状态', async ({ page }) => {
  const project = structuredClone(preset)
  const { background, windows } = project.layers[0].preset!
  if (background.kind !== 'image') throw Error('测试需要图片背景')
  background.image.locked = true
  windows[0].image.visible = false
  windows[1].image.locked = true
  await openArchive(page, makeArchive(project), 1)
  await page.locator('[data-layer=parent] .ps-name').click()
  await expect(button(page, '编辑预设')).toBeDisabled()
  await button(page, '解锁背景图片').click()
  await expect(button(page, '解除预设')).toBeDisabled()
  await button(page, '解锁背景全部打码层').click()
  await page.locator('.ps-delete-layer').click()
  await expect(page.locator('[data-layer]')).toHaveCount(2)
  const layers = await page.evaluate(async () => {
    const path = '/src/core/store.ts'
    const { useEditor }: typeof import('../src/core/store') = await import(path)
    return useEditor.getState().project.layers
  })
  expect(layers).toMatchObject([
    { id: 'first', visible: false },
    { id: 'second', locked: true },
  ])
})

test('3E 打开 V3 后自动与手动保存共用原授权，撤销重做同步同版项目和草稿', async ({ page }) => {
  await startBoth(page)
  const calls = await decodeCount(page)
  const native = await desktop(page, [response('v3', preset)])
  await open(page, 'v3')
  expect(await calls()).toBe(2)
  expect(await native.jsonValue()).toEqual({
    activated: [{ token: 'v3', writable: true }],
    writes: [],
  })
  expect(await snapshot(page)).toBeNull()
  await page.locator('[data-layer=parent] .ps-name').click()
  await page.keyboard.press('ArrowRight')
  const changed = await savedDraft(page, 'v3', moved, true)
  await save(page, 'v3')
  await page.keyboard.press('Control+z')
  const initial = await savedDraft(page, 'v3', preset, true)
  await page.keyboard.press('Control+y')
  expect(await savedDraft(page, 'v3', moved, true)).toEqual(changed)
  expect((await native.jsonValue()).writes).toEqual([
    auto('v3', changed),
    manual('v3', changed),
    auto('v3', initial),
    auto('v3', changed),
  ])
})

test('3E 恢复 V3 不改原记录、不继承同名授权，手动另存后只双写新目标', async ({ page }) => {
  const record = await seedDraft(page, preset)
  const calls = await decodeCount(page)
  const native = await desktop(page, [], ['restored'])
  await button(page, '恢复草稿').click()
  await idle(page)
  await expect(dirty(page)).toBeVisible()
  await expect(projectName(page)).toHaveText(record.name)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  expect(await calls()).toBe(2)
  await page.clock.fastForward(11000)
  expect(await snapshot(page)).toEqual(record)
  await page.locator('[data-layer=parent] .ps-name').click()
  await page.keyboard.press('ArrowRight')
  const changed = await savedDraft(page, '双窗', moved, false)
  expect(await native.jsonValue()).toEqual({ activated: [], writes: [] })
  await save(page, 'restored')
  await page.keyboard.press('Control+z')
  const initial = await savedDraft(page, 'restored', preset, true)
  expect((await native.jsonValue()).writes).toEqual([
    manual(null, changed),
    auto('restored', initial),
  ])
})

test('3E 已授权 V2 与 V3 跨版只写草稿，取消另存保留目标，撤销重做按磁盘版本重算', async ({
  page,
}) => {
  await startBoth(page)
  const source = { ...ordinary, layers: [{ ...picture, id: 'solo' }] }
  const edited = { ...source, width: 400 }
  // Reuse the existing image twice, with independent child IDs and no extra asset import.
  const parent = {
    ...preset.layers[0],
    preset: { ...preset.layers[0].preset!, background: { kind: 'transparent' as const } },
  }
  const upgraded: ProjectV3 = { ...edited, version: 3, layers: [...edited.layers, parent] }
  const native = await desktop(page, [response('v2', source)], [null, 'copy3', null])
  await open(page, 'v2')
  // Commit both changes before the debounce. Undo of just the preset must save the resized V2.
  await page.evaluate(async (parent) => {
    const modulePath = '/src/core/store.ts'
    const { useEditor } = (await import(
      /* @vite-ignore */ modulePath
    )) as typeof import('../src/core/store')
    const get = useEditor.getState
    get().resize(400, 160)
    if (!get().add([parent])) throw Error('未能添加预设')
  }, parent)
  const v3 = await savedDraft(page, 'v2', upgraded, false)
  await expect(page.locator('.draft-status')).toContainText('未获写入授权')
  expect((await native.jsonValue()).writes).toEqual([])
  await page.keyboard.press('Control+s')
  await idle(page)
  await expect(projectName(page)).toHaveText('v2.pixproj')
  await expect(dirty(page)).toBeVisible()
  expect((await snapshot(page))?.blob).toEqual(v3)
  expect((await native.jsonValue()).writes).toEqual([manual(null, v3)])

  await page.keyboard.press('Control+z')
  const v2 = await savedDraft(page, 'v2', edited, true)
  await page.keyboard.press('Control+y')
  expect(await savedDraft(page, 'v2', upgraded, false)).toEqual(v3)
  await save(page, 'copy3')
  const writes = [manual(null, v3), auto('v2', v2), manual(null, v3)]
  expect((await native.jsonValue()).writes).toEqual(writes)

  await page.keyboard.press('Control+z')
  expect(await savedDraft(page, 'copy3', edited, false)).toEqual(v2)
  await expect(page.locator('.draft-status')).toContainText('未获写入授权')
  await page.keyboard.press('Control+s')
  await idle(page)
  await expect(projectName(page)).toHaveText('copy3.pixproj')
  await expect(dirty(page)).toBeVisible()
  expect((await native.jsonValue()).writes).toEqual([...writes, manual(null, v2)])

  await page.keyboard.press('Control+y')
  await expect(dirty(page)).toHaveCount(0)
  await expect(page.locator('.draft-status')).toContainText('自动保存草稿和项目')
  await page.keyboard.press('ArrowRight')
  const next = { ...parent, x: 106, preset: { ...parent.preset, x: 7 } }
  const latest = await savedDraft(
    page,
    'copy3',
    { ...upgraded, layers: [...edited.layers, next] },
    true,
  )
  expect((await native.jsonValue()).writes).toEqual([
    ...writes,
    manual(null, v2),
    auto('copy3', latest),
  ])
})

test('4B 同版艺术装饰跨越旧件边界只写草稿，另存、撤销和重开按实际文件重算', async ({ page }) => {
  await startBoth(page)
  const source = { ...ordinary, layers: [picture, { ...picture, id: 'second' }] }
  const art = {
    ...source,
    layers: source.layers.map((l) => ({
      ...l,
      decoration: { artFrame: 'torn' as const, tape: true as const, padding: 8 },
    })),
  }
  const native = await desktop(
    page,
    [response('old', source), response('art', art)],
    [null, 'copy'],
  )
  await open(page, 'old')
  await page.keyboard.press('Control+a')
  await button(page, '艺术拼贴').click()
  await button(page, '应用风格').click()
  const project = await page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    return useEditor.getState().project
  })
  expect(project.layers.map((l) => l.decoration?.artFrame)).toEqual(['instant', 'instant'])
  const styled = await savedDraft(page, 'old', project, false)
  expect((await native.jsonValue()).writes).toEqual([])
  await page.keyboard.press('Control+s')
  await idle(page)
  await expect(projectName(page)).toHaveText('old.pixproj')
  expect((await snapshot(page))?.blob).toEqual(styled)
  await save(page, 'copy')
  const writes = [manual(null, styled), manual(null, styled)]
  await page.keyboard.press('Control+z')
  await savedDraft(page, 'copy', source, false)
  expect((await native.jsonValue()).writes).toEqual(writes)
  await page.keyboard.press('Control+y')
  await expect(dirty(page)).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  const moved = await savedDraft(
    page,
    'copy',
    {
      ...project,
      layers: project.layers.map((l) => ({ ...l, x: l.x + 1 })),
    },
    true,
  )
  await open(page, 'art')
  await number(page, '画布宽度', 360)
  const resized = await savedDraft(page, 'art', { ...art, width: 360 }, true)
  expect(await native.jsonValue()).toEqual({
    activated: [
      { token: 'old', writable: true },
      { token: 'art', writable: true },
    ],
    writes: [...writes, auto('copy', moved), auto('art', resized)],
  })
})

test('3E V1 仍需手动保存为 V2 才能双写原文件', async ({ page }) => {
  await startBoth(page)
  const native = await desktop(page, [response('legacy', { ...ordinary, version: 1 })])
  await open(page, 'legacy')
  await page.locator('[data-layer=first] .ps-name').click()
  await page.keyboard.press('ArrowRight')
  const changed = await savedDraft(
    page,
    'legacy',
    { ...ordinary, layers: [{ ...picture, x: 33 }] },
    false,
  )
  expect(await native.jsonValue()).toEqual({
    activated: [{ token: 'legacy', writable: false }],
    writes: [],
  })
  await save(page, 'legacy')
  await page.keyboard.press('Control+z')
  const initial = await savedDraft(page, 'legacy', ordinary, true)
  expect((await native.jsonValue()).writes).toEqual([
    manual('legacy', changed),
    auto('legacy', initial),
  ])
})
