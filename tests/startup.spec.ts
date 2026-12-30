import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { ProjectV2 } from '../src/model'
import { encodeArchive } from '../src/project/archive'
import { snapshot } from './draft-record'
import { button, field, number } from './png-helpers'

const source = new PNG({ width: 32, height: 32 })
source.data.fill(Buffer.from([27, 110, 194, 255]))
const png = PNG.sync.write(source)
const assetId = createHash('sha256').update(png).digest('hex')
const project: ProjectV2 = {
  version: 2,
  width: 320,
  height: 160,
  layers: [
    {
      id: 'photo',
      name: '封面照片',
      assetId,
      x: 100,
      y: 80,
      width: 32,
      height: 32,
      rotation: 0,
      opacity: 1,
      visible: true,
    },
  ],
}
const manifest = {
  format: 'pixel-studio',
  formatVersion: 2,
  project,
  assets: [{ id: assetId, name: '照片.png', mime: 'image/png', size: png.length }],
}
const archive = encodeArchive(
  new Map([
    ['project.json', Buffer.from(JSON.stringify(manifest))],
    ['assets/' + assetId, png],
  ]),
)

const home = (page: Page) => page.getByRole('main', { name: '启动选择', exact: true })
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })

async function expectHome(page: Page) {
  await expect(home(page)).toBeVisible()
  await expect(home(page).getByRole('heading', { name: '最近项目', exact: true })).toBeVisible()
  for (const name of ['自由画布', '快速拼图', '新建项目', '打开项目']) {
    const entry = home(page).getByRole('button', { name, exact: true })
    await expect(entry).toBeVisible()
    await expect(entry).toBeEnabled()
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.ps-shell')).toBeHidden()
}

async function expectEditor(page: Page, name: string, restored = false) {
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('canvas.upper-canvas')).toBeVisible()
  await expect(home(page)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.ps-project bdi')).toHaveText(name)
  await expect(dirty(page)).toHaveCount(restored ? 1 : 0)
  await expect(button(page, '撤销 (Ctrl+Z)')).toBeDisabled()
  await expect(button(page, '重做 (Ctrl+Y)')).toBeDisabled()
}

// Observe the live editor while its controls are unavailable. A reset to a second
// blank document would look identical on screen but would change documentEpoch.
function editorState(page: Page) {
  return page.evaluate(async () => {
    const path = '/tests/renderer.ts'
    const { useEditor }: typeof import('./renderer') = await import(path)
    const { documentEpoch, project, tool, dirty, canUndo, canRedo } = useEditor.getState()
    return { documentEpoch, project, tool, dirty, canUndo, canRedo }
  })
}

async function freeCanvas(page: Page) {
  await button(page, '自由画布').click()
  await expectEditor(page, '未命名项目')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await expect(button(page, '选择 (V)')).toHaveAttribute('aria-pressed', 'true')
}

test('3G 无草稿时展示启动选择，明确选择自由画布后才进入空白编辑器', async ({ page }) => {
  await page.goto('/')
  await expectHome(page)
  expect(await snapshot(page)).toBeNull()
  await freeCanvas(page)
  await page.keyboard.press('t')
  await expect(button(page, '添加文字 (T)')).toHaveAttribute('aria-pressed', 'true')
  expect(await snapshot(page)).toBeNull()
})

async function startWithDraft(page: Page) {
  await page.goto('/')
  await expect(home(page)).toBeVisible()
  const blank = await editorState(page)
  const draft = {
    version: 2 as const,
    name: '未定稿.pixproj',
    savedAt: Date.now(),
    blob: [...archive],
  }
  await snapshot(page, draft)
  await page.reload()
  await expect(page.getByRole('dialog', { name: '恢复本地草稿' })).toContainText(draft.name)
  await expect(page.locator('main[aria-label="启动选择"]')).toBeHidden()
  await expect(page.locator('.ps-shell')).toBeHidden()
  expect(await editorState(page)).toEqual(blank)
  return draft
}

test('3G 保留草稿回到启动选择，进入自由画布再编辑仍保留原记录', async ({ page }) => {
  await page.clock.install()
  const draft = await startWithDraft(page)
  await button(page, '保留草稿').click()
  await expectHome(page)
  await expect(home(page).getByRole('alert')).toContainText('已保留原草稿')
  expect(await snapshot(page)).toEqual(draft)
  await freeCanvas(page)
  await number(page, '画布宽度', 640)
  await page.clock.fastForward(11000)
  await expect(page.locator('.draft-status')).toContainText('已保留原草稿')
  expect(await snapshot(page)).toEqual(draft)
})

test('3G 确认丢弃才清除草稿并展示启动选择，下一次编辑可重新保存草稿', async ({ page }) => {
  const draft = await startWithDraft(page)
  await button(page, '丢弃草稿').click()
  await expect(button(page, '确认丢弃')).toBeVisible()
  await expect(home(page)).toHaveCount(0)
  expect(await snapshot(page)).toEqual(draft)
  await button(page, '确认丢弃').click()
  await expectHome(page)
  expect(await snapshot(page)).toBeNull()
  await freeCanvas(page)
  await number(page, '画布宽度', 640)
  await expect(page.locator('.draft-status')).toHaveAttribute('data-kind', 'saved', {
    timeout: 10000,
  })
  expect(await snapshot(page)).toMatchObject({ version: 2, name: null })
})

test('3G 明确恢复后直接进入原项目，保留未保存状态与可编辑图层', async ({ page }) => {
  const draft = await startWithDraft(page)
  await button(page, '恢复草稿').click()
  await expectEditor(page, draft.name, true)
  expect((await editorState(page)).project).toEqual(project)
  expect(await snapshot(page)).toEqual(draft)
  await page.locator('[data-layer=photo] .ps-name').click()
  await page.keyboard.press('ArrowRight')
  await expect(field(page, '位置 X')).toHaveValue('101')
  await page.keyboard.press('Control+z')
  await expect(field(page, '位置 X')).toHaveValue('100')
  await expect(dirty(page)).toBeVisible()
})

test('3G 启动页选择文件取消或项目损坏均可重试，读取成功后进入编辑器', async ({ page }) => {
  await page.goto('/')
  await expectHome(page)
  const before = await editorState(page)
  const choose = async () => {
    const next = page.waitForEvent('filechooser')
    await button(page, '打开项目').click()
    return next
  }
  await (await choose()).element().dispatchEvent('cancel')
  await expect(page.locator('.operation')).toHaveCount(0)
  await expectHome(page)
  expect(await editorState(page)).toEqual(before)
  const name = '示例.pixproj'
  const mimeType = 'application/zip'
  await (await choose()).setFiles({ name, mimeType, buffer: Buffer.from([1, 2, 3]) })
  await expect(page.getByText('项目 ZIP 已截断')).toBeVisible()
  await expectHome(page)
  expect(await editorState(page)).toEqual(before)
  expect(await snapshot(page)).toBeNull()
  await (await choose()).setFiles({ name, mimeType, buffer: Buffer.from(archive) })
  await expectEditor(page, name)
  expect((await editorState(page)).project).toEqual(project)
  await expect(page.locator('[data-layer] .ps-name')).toHaveText('封面照片')
})

const recent = { id: '7b'.repeat(32), name: '海报.pixproj' }
const openRecent = ['open_recent_project', { id: recent.id }]
const activate = (token: string) => ['activate_project', { token, writable: true }]

function response(token: string, bytes: Uint8Array = archive) {
  const header = Buffer.from(JSON.stringify({ name: recent.name, token }))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  return [...size, ...header, ...bytes]
}

// Install before navigation so the real startup effect can request the list.
// Keep the close listener so we can exercise the real guard while an IndexedDB job is pending.
async function desktop(
  page: Page,
  replies: (string | number[])[],
  entries: (typeof recent)[] | null = [recent],
) {
  await page.addInitScript(
    ({ recent, replies, entries }) => {
      let sequence = 0
      const callbacks = new Map<number, (event: object) => Promise<void>>()
      const calls: unknown[] = []
      const session = { lists: 0, drops: 0, destroyed: 0, close: async () => {} }
      Object.assign(window, {
        isTauri: true,
        startupCalls: calls,
        startupSession: session,
        __TAURI_INTERNALS__: {
          metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
          transformCallback(callback: (event: object) => Promise<void>) {
            callbacks.set(++sequence, callback)
            return sequence
          },
          async invoke(
            command: string,
            args?: { token?: string; event?: string; handler?: number },
            options?: { headers?: Record<string, string> },
          ) {
            if (command === 'plugin:event|listen') {
              if (args?.event === 'tauri://close-requested') {
                const callback = callbacks.get(args.handler!)!
                session.close = () => callback({ event: args.event, id: 1, payload: null })
              }
              return ++sequence
            }
            if (command === 'plugin:window|destroy') return ++session.destroyed
            if (command === 'enable_image_drop') return ++session.drops
            if (command === 'list_recent_projects') {
              session.lists++
              if (!entries) throw Error('无法读取记录')
              return entries
            }
            if (command === 'save_project') {
              const token = options?.headers?.['x-pixel-project-token']
              calls.push([command, token])
              return { name: recent.name, token }
            }
            calls.push([command, args])
            if (command === 'open_recent_project' || command === 'open_project') {
              const reply = replies.shift()
              if (!reply) throw Error('意外的打开项目请求')
              if (typeof reply === 'string') throw Error(reply)
              return Uint8Array.from(reply).buffer
            }
            if (command === 'activate_project') {
              if (args?.token === 'rejected') throw Error('项目凭据已失效')
              return
            }
            throw Error(command)
          },
        },
      })
    },
    { recent, replies, entries },
  )
  await page.goto('/')
  await expectHome(page)
  const entry = home(page).getByRole('button', { name: recent.name, exact: true })
  if (entries) await expect(home(page).getByRole('listitem')).toHaveCount(entries.length)
  else await expect(home(page).getByText('无法读取最近项目')).toBeVisible()
  const calls = () =>
    page.evaluate(() => (window as Window & { startupCalls?: unknown[] }).startupCalls)
  expect(await calls()).toEqual([])
  const session = (close = false) =>
    page.evaluate(async (close) => {
      const { startupSession: s } = window as Window & {
        startupSession?: {
          lists: number
          drops: number
          destroyed: number
          close: () => Promise<void>
        }
      }
      if (!s) throw Error('未安装桌面模拟接口')
      if (close) await s.close()
      return { lists: s.lists, drops: s.drops, destroyed: s.destroyed }
    }, close)
  expect(await session()).toEqual({ lists: 1, drops: 0, destroyed: 0 })
  return { entry, calls, session }
}

test('3G 启动阶段不执行编辑器的工具、导入、保存、导出或帮助快捷键', async ({ page }) => {
  const { calls } = await desktop(page, [])
  const before = await editorState(page)
  for (const key of ['b', 'n', 't', 'Control+i', 'Control+s', 'Control+e', '?']) {
    await page.keyboard.press(key)
  }
  await expectHome(page)
  expect(await editorState(page)).toEqual(before)
  expect(await calls()).toEqual([])
  expect(await snapshot(page)).toBeNull()
})

test('3G 最近列表不可用时仍可手动打开项目，原生选择取消后可重试', async ({ page }) => {
  const { calls } = await desktop(page, [[], response('picked')], null)
  const before = await editorState(page)
  const open = button(page, '打开项目')
  await open.click()
  await expectHome(page)
  expect(await editorState(page)).toEqual(before)
  const pick = ['open_project', { currentToken: undefined }]
  expect(await calls()).toEqual([pick])
  await open.click()
  await expectEditor(page, recent.name)
  expect((await editorState(page)).project).toEqual(project)
  expect(await calls()).toEqual([pick, pick, activate('picked')])
})

test('3G 同名最近项按使用顺序区分，点击第二项只按它的 ID 打开并启用拖放', async ({ page }) => {
  const second = { ...recent, id: 'recent-second' }
  const { calls, session } = await desktop(page, [response('chosen')], [recent, second])
  await expect(button(page, `${recent.name}，最近第 1 项`)).toBeVisible()
  await button(page, `${recent.name}，最近第 2 项`).click()
  await expectEditor(page, recent.name)
  expect(await calls()).toEqual([['open_recent_project', { id: second.id }], activate('chosen')])
  expect(await session()).toEqual({ lists: 1, drops: 1, destroyed: 0 })
})

test('3G 保留同名草稿后显式打开最近项目，双写暂停期间不显示自动写入目标', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage.setItem('pixel-theme', 'light')
    localStorage.setItem('pixel-studio:autosave-mode', 'both')
  })
  const { entry, calls, session } = await desktop(page, [response('new')])
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  const draft = await snapshot(page, {
    version: 2,
    name: recent.name,
    savedAt: Date.now(),
    blob: [...archive],
  })
  await page.reload()
  await expect(button(page, '保留草稿')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await session()).toEqual({ lists: 0, drops: 0, destroyed: 0 })
  await button(page, '保留草稿').click()
  await entry.click()
  await expectEditor(page, recent.name)
  await button(page, '文件').click()
  await page.getByRole('menuitem', { name: '自动保存设置', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('已保留原草稿')
  await expect(dialog).not.toContainText('自动写入目标')
  await page.keyboard.press('Escape')
  await number(page, '画布宽度', 777)
  await page.clock.fastForward(11000)
  expect(await snapshot(page)).toEqual(draft)
  expect(await calls()).toEqual([openRecent, activate('new')])
})

async function delayDelete(page: Page, failVerification: boolean) {
  await button(page, '丢弃草稿').click()
  const gate = await page.evaluateHandle((failVerification) => {
    const gate = { release: null as (() => void) | null }
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      const request = remove.call(this, key)
      if (this.name === 'drafts' && key === 'current') {
        IDBObjectStore.prototype.delete = remove
        const tx = this.transaction
        tx.addEventListener('complete', (event) => {
          event.stopImmediatePropagation()
          if (failVerification) {
            const read = IDBObjectStore.prototype.getAll
            IDBObjectStore.prototype.getAll = function () {
              IDBObjectStore.prototype.getAll = read
              throw new Error('无法核实草稿')
            }
          }
          gate.release = () => tx.oncomplete?.(event)
        })
      }
      return request
    }
    return gate
  }, failVerification)
  await button(page, '确认丢弃').click()
  await expect.poll(() => gate.evaluate((g) => !!g.release)).toBe(true)
  return () => gate.evaluate((g) => g.release!())
}

function unloadBlocked(page: Page) {
  return page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
}

test('3G 丢弃事务完成通知迟到时拒绝原生关闭，超时核实删除后允许关闭', async ({ page }) => {
  await page.clock.install()
  const { session } = await desktop(page, [])
  await startWithDraft(page)
  const release = await delayDelete(page, false)
  expect(await session(true)).toEqual({ lists: 0, drops: 0, destroyed: 0 })
  expect(await unloadBlocked(page)).toBe(true)
  await page.clock.fastForward(16000)
  await expectHome(page)
  await release()
  expect(await snapshot(page)).toBeNull()
  expect(await unloadBlocked(page)).toBe(false)
  expect(await session(true)).toEqual({ lists: 1, drops: 0, destroyed: 1 })
})

test('3G 丢弃超时且无法核实，仍可从内存恢复，不能误报草稿已保留或已保存', async ({ page }) => {
  await page.clock.install()
  const { session } = await desktop(page, [])
  const draft = await startWithDraft(page)
  const release = await delayDelete(page, true)
  await page.clock.fastForward(16000)
  await expect(page.getByRole('alert')).toContainText('无法确认')
  await expect(button(page, '保留草稿')).toHaveCount(0)
  await release()
  expect(await session(true)).toEqual({ lists: 0, drops: 0, destroyed: 0 })
  expect(await unloadBlocked(page)).toBe(true)
  await button(page, '恢复草稿').click()
  await expectEditor(page, draft.name, true)
  await expect(page.locator('.draft-status')).toContainText('手动保存')
  expect((await editorState(page)).project).toEqual(project)
  expect(await snapshot(page)).toBeNull()
})

test('3G 删除结果不明时须明确放弃内存副本才能从启动页退出', async ({ page }) => {
  await page.clock.install()
  const { session } = await desktop(page, [])
  await startWithDraft(page)
  const release = await delayDelete(page, true)
  await page.clock.fastForward(16000)
  await expect(page.getByRole('alert')).toContainText('无法确认')
  await release()
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.keyboard.press('Escape')
  await expect(button(page, '恢复草稿')).toBeEnabled()
  expect(await session(true)).toEqual({ lists: 0, drops: 0, destroyed: 0 })
  page.once('dialog', (dialog) => dialog.accept())
  await button(page, '跳过恢复').click()
  await expectHome(page)
  await expect(home(page).getByRole('alert')).toContainText('无法确认')
  expect(await unloadBlocked(page)).toBe(false)
  expect(await session(true)).toEqual({ lists: 1, drops: 0, destroyed: 1 })
})

test('3G 最近项目不自动打开，失效时保留启动页，重试只发送标识', async ({ page }) => {
  const { entry, calls } = await desktop(page, ['项目文件已移走', response('fresh')])
  const before = await editorState(page)
  await entry.click()
  await expect(page.getByText('项目文件已移走')).toBeVisible()
  await expectHome(page)
  expect(await editorState(page)).toEqual(before)
  expect(await calls()).toStrictEqual([openRecent])
  await entry.click()
  await expectEditor(page, recent.name)
  expect((await editorState(page)).project).toEqual(project)
  expect(await calls()).toStrictEqual([openRecent, openRecent, activate('fresh')])
  await page.reload()
  await expectHome(page)
  await expect(entry).toBeVisible()
  expect(await calls()).toEqual([])
})

test('3G 最近项目校验失败不激活，激活失败释放暂存素材，重试后只用新授权保存', async ({ page }) => {
  const { entry, calls } = await desktop(page, [
    response('broken', Uint8Array.of(1)),
    response('rejected'),
    response('retry'),
  ])
  const before = await editorState(page)
  await entry.click()
  await expect(page.getByText('项目 ZIP 已截断')).toBeVisible()
  await expectHome(page)
  expect(await calls()).toStrictEqual([openRecent])
  const staged = await page.evaluateHandle(() => {
    const urls = new Set<string>()
    const stats = { created: 0, released: 0 }
    const create = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    URL.createObjectURL = (file) => {
      const url = create(file)
      if (file instanceof File && file.type === 'image/png') {
        stats.created++
        urls.add(url)
      }
      return url
    }
    URL.revokeObjectURL = (url) => {
      if (urls.delete(url)) stats.released++
      revoke(url)
    }
    return stats
  })
  await entry.click()
  await expect(page.getByText('项目凭据已失效')).toBeVisible()
  await expectHome(page)
  expect(await staged.jsonValue()).toEqual({ created: 1, released: 1 })
  expect(await editorState(page)).toEqual(before)
  expect(await snapshot(page)).toBeNull()
  const failed = [openRecent, openRecent, activate('rejected')]
  expect(await calls()).toStrictEqual(failed)
  await entry.click()
  await expectEditor(page, recent.name)
  await expect(page.locator('[data-layer] .ps-name')).toHaveText('封面照片')
  expect(await staged.jsonValue()).toEqual({ created: 2, released: 1 })
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('项目已保存')
  expect(await calls()).toStrictEqual([
    ...failed,
    openRecent,
    activate('retry'),
    ['save_project', 'retry'],
  ])
})
