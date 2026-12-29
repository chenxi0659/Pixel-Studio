import { expect, test, type Page } from '@playwright/test'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { parseManifest } from '../src/project/manifest'
import { snapshot } from './draft-record'
import { button, field, number } from './png-helpers'

const draft = '仅保存恢复数据'
const both = '恢复数据和项目文件'
const off = '关闭自动保存'
type Mode = typeof draft | typeof both | typeof off
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })
const idle = (page: Page) => expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
const width = (page: Page) => field(page, '画布宽度')

test.beforeEach(async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await idle(page)
})

async function mode(page: Page, current: Mode, next?: Mode) {
  await button(page, '文件').click()
  await page.getByRole('menuitem', { name: '自动保存设置', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const radio = (name: Mode) => dialog.getByRole('radio', { name, exact: true })
  await expect(radio(current)).toBeChecked()
  if (next) {
    await radio(next).check()
    await dialog.getByRole('button', { name: '应用', exact: true }).click()
  } else await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
}

async function resize(page: Page, value: number) {
  await number(page, '画布宽度', value)
  await width(page).blur()
}

function archivedWidth(bytes: number[]) {
  const entries = decodeArchive(Uint8Array.from(bytes))
  const { formatVersion, project } = parseManifest(entries.get('project.json')!)
  expect(formatVersion).toBe(2)
  return project.width
}

async function expectDraft(page: Page, value: number) {
  await page.clock.fastForward(2000)
  await expect
    .poll(async () => {
      const record = await snapshot(page)
      return record && archivedWidth(record.blob)
    })
    .toBe(value)
}

function openResponse(version: 1 | 2) {
  const project = { version, width: 600 + version, height: 480, layers: [] }
  const manifest = { format: 'pixel-studio', formatVersion: version, project, assets: [] }
  const zip = encodeArchive(new Map([['project.json', Buffer.from(JSON.stringify(manifest))]]))
  const header = Buffer.from(
    JSON.stringify({ name: `原件${version}.pixproj`, token: `v${version}` }),
  )
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  return [...size, ...header, ...zip]
}

// 浏览器启动完成后只替换原生项目命令。三次无凭据保存依次选择 A、取消、选择 B。
async function desktop(page: Page, outcome: 'ok' | 'hold' | 'fail' = 'ok') {
  const state = await page.evaluateHandle(
    ({ outcome, files }) => {
      const targets = ['a', null, 'b']
      let active: string | undefined
      const writes: { command: string; token: string | null; bytes: number[] }[] = []
      const state = { writes, release: null as (() => void) | null }
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          async invoke(
            command: string,
            args: Uint8Array | ArrayBuffer | { token?: string },
            options?: { headers: Record<string, string> },
          ) {
            if (command === 'open_project') return Uint8Array.from(files.shift()!).buffer
            if (command === 'activate_project') {
              active = 'token' in args ? args.token : undefined
              return
            }
            if (args instanceof ArrayBuffer) args = new Uint8Array(args)
            if (!(args instanceof Uint8Array)) throw Error(command)
            const token = options?.headers['x-pixel-project-token'] ?? null
            writes.push({ command, token, bytes: [...args] })
            if (command === 'save_project') {
              const selected = token ?? targets.shift()
              if (!selected) return null
              active = selected
              return { name: selected + '.pixproj', token: selected }
            }
            if (command !== 'autosave_project' || token !== active) throw Error('无有效授权')
            if (outcome === 'fail') throw Error('目标文件被占用')
            if (outcome === 'hold')
              await new Promise<void>((resolve) => {
                state.release = resolve
              })
          },
        },
      })
      return state
    },
    { outcome, files: [openResponse(2), openResponse(1)] },
  )
  return {
    writes: async () =>
      (await state.evaluate((s) => s.writes)).map(({ command, token, bytes }) => [
        command,
        token,
        archivedWidth(bytes),
      ]),
    release: () => state.evaluate((s) => s.release!()),
  }
}

const manual = (value: number) => ['save_project', null, value]
const auto = (value: number, token = 'a') => ['autosave_project', token, value]

async function save(page: Page) {
  await resize(page, 320)
  await page.keyboard.press('Control+s')
  await expect(page.locator('header')).toContainText('a.pixproj')
  await idle(page)
  await expect(dirty(page)).toHaveCount(0)
}

test('默认仅保存恢复数据，即使已经手动保存过项目', async ({ page }) => {
  await mode(page, draft)
  const native = await desktop(page)
  await save(page)
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  await resize(page, 410)
  await expectDraft(page, 410)
  expect(workers).toContainEqual(expect.stringContaining('draft.worker'))
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual([manual(320)])
})

test('关闭自动保存后重启仍关闭，已授权项目也不写草稿或文件', async ({ page }) => {
  await mode(page, draft, off)
  await page.reload()
  await idle(page)
  await mode(page, off)
  const native = await desktop(page)
  await save(page)
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  await resize(page, 420)
  await page.clock.fastForward(11000)
  await expect(dirty(page)).toBeVisible()
  expect(await snapshot(page)).toBeNull()
  expect(workers).not.toContainEqual(expect.stringContaining('draft.worker'))
  expect(await native.writes()).toEqual([manual(320)])
})

test('浏览器双写模式只更新恢复数据，不自动下载', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await mode(page, draft, both)
  await resize(page, 430)
  await expectDraft(page, 430)
  await page.clock.fastForward(2000)
  await expect(dirty(page)).toBeVisible()
  expect(downloads).toEqual([])
})

test('双写成功更新保存点并保留草稿，新建后不再写入原项目', async ({ page }) => {
  const native = await desktop(page)
  await mode(page, draft, both)
  await save(page)
  await resize(page, 440)
  await expectDraft(page, 440)
  await expect(dirty(page)).toHaveCount(0)
  await expectDraft(page, 440) // 经过保存点的清理延迟后仍可恢复
  expect(await native.writes()).toEqual([manual(320), auto(440)])
  await page.keyboard.press('Control+n')
  await expect(width(page)).toHaveValue('1920')
  await resize(page, 441)
  await expectDraft(page, 441)
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual([manual(320), auto(440)])
  await page.keyboard.press('Control+s')
  await expect.poll(native.writes).toEqual([manual(320), auto(440), manual(441)])
})

test('原生写入途中撤销或重做到旧保存点，最终文件和草稿跟随当前画板', async ({ page }) => {
  const native = await desktop(page, 'hold')
  await mode(page, draft, both)
  await save(page)
  await resize(page, 450)
  const writes = [manual(320)]
  for (const [pending, key] of [
    [450, 'z'],
    [1920, 'y'],
  ] as const) {
    if (key === 'y') await page.keyboard.press('Control+z')
    await page.clock.fastForward(2000)
    writes.push(auto(pending))
    await expect.poll(native.writes).toEqual(writes)
    await page.keyboard.press('Control+' + key)
    await expect(width(page)).toHaveValue('320')
    await native.release()
    await page.clock.fastForward(2000)
    writes.push(auto(320))
    await expect.poll(native.writes).toEqual(writes)
    await expect(dirty(page)).toBeVisible()
    await native.release()
    await expect(dirty(page)).toHaveCount(0)
    await expectDraft(page, 320)
  }
})

test('取消另存保留原授权，另存成功后只写新目标', async ({ page }) => {
  const native = await desktop(page)
  await mode(page, draft, both)
  await save(page)
  for (const [target, value] of [
    ['a', 460],
    ['b', 461],
  ] as const) {
    await page.keyboard.press('Control+Shift+s')
    await idle(page)
    await expect(page.locator('header')).toContainText(target + '.pixproj')
    await resize(page, value)
    await expectDraft(page, value)
    await expect(dirty(page)).toHaveCount(0)
  }
  expect(await native.writes()).toEqual([
    manual(320),
    manual(320),
    auto(460),
    manual(460),
    auto(461, 'b'),
  ])
})

test('写入失败保留可恢复草稿，重启恢复同名项目不继承授权', async ({ page }) => {
  const native = await desktop(page, 'fail')
  await mode(page, draft, both)
  await save(page)
  await resize(page, 470)
  await expectDraft(page, 470)
  await expect(page.locator('.draft-status')).toContainText('项目写入失败')
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual([manual(320), auto(470)])
  await page.reload()
  await expect(button(page, '恢复草稿')).toBeVisible()
  const fresh = await desktop(page)
  await button(page, '恢复草稿').click()
  await idle(page)
  await expect(width(page)).toHaveValue('470')
  await expect(page.locator('header')).toContainText('a.pixproj')
  await mode(page, both)
  await resize(page, 471)
  await expectDraft(page, 471)
  await expect(dirty(page)).toBeVisible()
  expect(await fresh.writes()).toEqual([])
  await page.keyboard.press('Control+s')
  await expect.poll(fresh.writes).toEqual([manual(471)])
})

test('打开 V2 即可双写，接着打开 V1 只写草稿并保护两个原件', async ({ page }) => {
  const native = await desktop(page)
  await mode(page, draft, both)
  for (const version of [2, 1]) {
    await page.keyboard.press('Control+o')
    await expect(width(page)).toHaveValue(String(600 + version))
    await idle(page)
    await resize(page, 480 + version)
    await expectDraft(page, 480 + version)
    await expect(dirty(page)).toHaveCount(version === 2 ? 0 : 1)
    expect(await native.writes()).toEqual([auto(482, 'v2')])
  }
})
