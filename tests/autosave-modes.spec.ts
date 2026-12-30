import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { decodeArchive, encodeArchive } from '../src/project/archive'
import { parseManifest } from '../src/project/manifest'
import { snapshot } from './draft-record'
import { enterEditor } from './enterEditor'
import { button, field, number } from './png-helpers'

const draft = '仅保存恢复数据'
const both = '恢复数据和项目文件'
const off = '关闭自动保存'
type Mode = typeof draft | typeof both | typeof off
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })
const idle = (page: Page) => expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
const width = (page: Page) => field(page, '画布宽度')

test.beforeEach(async ({ page }, info) => {
  if (!info.tags.includes('@realtime')) await page.clock.install()
  await page.goto('/')
  await enterEditor(page)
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
      return record?.version === 2 ? archivedWidth(record.blob) : null
    })
    .toBe(value)
}

function openResponse(version: 1 | 2) {
  const project = { version, width: 600 + version, height: 480, layers: [] }
  const manifest = { format: 'pixel-studio', formatVersion: version, project, assets: [] }
  const zip = encodeArchive(new Map([['project.json', Buffer.from(JSON.stringify(manifest))]]))
  const token = `v${version}`
  const header = Buffer.from(JSON.stringify({ name: `原件${version}.pixproj`, token }))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  return { token, bytes: [...size, ...header, ...zip] }
}

// 浏览器启动完成后只替换原生项目命令。记录所有尝试，另按实际完成顺序更新文件内容。
async function desktop(
  page: Page,
  outcome: 'ok' | 'hold' | 'fail' | 'failAs' | 'conflict' | 'lateConflict' = 'ok',
) {
  const state = await page.evaluateHandle(
    ({ outcome, files }) => {
      const targets = ['a', outcome === 'failAs' ? 'failed' : null, 'b']
      let candidate: string | undefined
      let writable = false
      const writes: { command: string; token: string | null; bytes: number[] }[] = []
      const saved: Record<string, number[]> = {}
      const state = {
        writes,
        saved,
        opens: 0,
        active: null as string | null,
        release: null as (() => void) | null,
      }
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          async invoke(
            command: string,
            args?: Uint8Array | ArrayBuffer | { token?: string; writable?: boolean },
            options?: { headers: Record<string, string> },
          ) {
            if (command === 'enable_image_drop') return
            if (command === 'open_project') {
              state.opens++
              if (outcome === 'lateConflict') return new ArrayBuffer(0)
              const file = files.shift()!
              candidate = file.token
              return Uint8Array.from(file.bytes).buffer
            }
            if (command === 'activate_project') {
              const token = args && 'token' in args ? (args.token ?? null) : null
              if (token !== null && token !== candidate) throw Error('项目凭据已失效')
              state.active = token
              writable = !!args && 'writable' in args && args.writable === true
              candidate = undefined
              return
            }
            if (args instanceof ArrayBuffer) args = new Uint8Array(args)
            if (!(args instanceof Uint8Array)) throw Error(command)
            const token = options?.headers['x-pixel-project-token'] ?? null
            const bytes = [...args]
            writes.push({ command, token, bytes })
            if (state.release) throw Error('上一次项目写入尚未完成')
            if (token !== null && token !== state.active) throw Error('项目凭据已失效')
            if (token === 'a' && outcome === 'conflict') throw 'PROJECT_CHANGED'
            if (command === 'save_project') {
              const selected = token ?? targets.shift()
              if (!selected) return null
              if (selected === 'failed') throw Error('另存失败：目标文件被占用')
              state.active = selected
              writable = true
              candidate = undefined
              saved[selected] = bytes
              return { name: selected + '.pixproj', token: selected }
            }
            if (command !== 'autosave_project' || !token || !writable) throw Error('无有效授权')
            if (outcome === 'fail') throw Error('目标文件被占用')
            if (outcome === 'hold' || outcome === 'lateConflict') {
              await new Promise<void>((resolve) => {
                state.release = resolve
              })
              state.release = null
              if (outcome === 'lateConflict') throw 'PROJECT_CHANGED'
            }
            saved[token] = bytes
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
    active: () => state.evaluate((s) => s.active),
    opens: () => state.evaluate((s) => s.opens),
    saved: (token = 'a') => state.evaluate((s, key) => s.saved[key], token),
    release: () => state.evaluate((s) => s.release!()),
  }
}

const manual = (value: number, token: string | null = null) => ['save_project', token, value]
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
  await enterEditor(page)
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

test('恢复 V1 草稿后切换三档保留原记录，首次编辑才写 V2', async ({ page }) => {
  const bytes = Buffer.from(openResponse(1).bytes)
  const record = {
    version: 1 as const,
    name: '旧草稿.pixproj',
    savedAt: 1234567,
    blob: [...bytes.subarray(4 + bytes.readUInt32LE(0))],
  }
  await snapshot(page, record)
  await page.reload()
  await button(page, '恢复草稿').click()
  await idle(page)
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  for (const [from, to] of [
    [draft, both],
    [both, off],
    [off, draft],
  ] as const) {
    await mode(page, from, to)
    await page.clock.fastForward(11000)
    await expect(dirty(page)).toBeVisible()
    if (to !== off)
      await expect(page.locator('.draft-status')).toHaveAttribute('data-kind', 'saved')
    expect(await snapshot(page)).toEqual(record)
    expect(workers).toHaveLength(0)
  }
  await resize(page, 431)
  await expectDraft(page, 431)
  expect((await snapshot(page))?.version).toBe(2)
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

for (const automatic of [true, false]) {
  test(`${automatic ? '自动' : '手动'}写入发现外部替换，撤销仍未保存，另存前只写草稿`, async ({
    page,
  }) => {
    const native = await desktop(page, 'conflict')
    if (automatic) await mode(page, draft, both)
    await save(page)
    await resize(page, 470)
    if (automatic) {
      await expectDraft(page, 470)
      await expect(page.locator('.draft-status')).toContainText('另存为')
    } else {
      await page.keyboard.press('Control+s')
      await expect(page.locator('.notice')).toContainText('另存为')
      await idle(page)
    }
    const attempted = [manual(320), automatic ? auto(470) : manual(470, 'a')]
    expect(await native.writes()).toEqual(attempted)
    await page.keyboard.press('Control+z')
    await expect(width(page)).toHaveValue('320')
    await expect(dirty(page)).toBeVisible()
    await expectDraft(page, 320)
    await page.keyboard.press('Control+s')
    await expect(page.locator('.notice')).toContainText('另存为')
    await idle(page)
    await page.clock.fastForward(11000)
    expect(await native.writes()).toEqual(attempted)
    for (const name of ['a', 'b']) {
      await page.keyboard.press('Control+Shift+s')
      await idle(page)
      await expect(page.locator('header')).toContainText(name + '.pixproj')
      await expect(dirty(page)).toHaveCount(name === 'b' ? 0 : 1)
    }
    if (!automatic) await mode(page, draft, both)
    await resize(page, 471)
    await expectDraft(page, 471)
    await expect(dirty(page)).toHaveCount(0)
    expect(await native.writes()).toEqual([...attempted, manual(320), manual(320), auto(471, 'b')])
  })
}

for (const undo of [true, false]) {
  test(`原生冲突迟到：${undo ? '撤销至旧保存点' : '新编辑后按 Ctrl+S'}仍只写当前草稿`, async ({
    page,
  }) => {
    const native = await desktop(page, 'lateConflict')
    await mode(page, draft, both)
    await save(page)
    await resize(page, 472)
    await expectDraft(page, 472)
    const attempted = [manual(320), auto(472)]
    await expect.poll(native.writes).toEqual(attempted)
    if (undo) {
      await page.keyboard.press('Control+z')
      await expect(dirty(page)).toHaveCount(0)
      await page.clock.fastForward(2000) // Save-point cleanup is now queued behind the native write.
    } else {
      await resize(page, 473)
      await page.keyboard.press('Control+s')
      await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'true')
    }
    await native.release()
    await idle(page)
    await expect(dirty(page)).toBeVisible()
    await expectDraft(page, undo ? 320 : 473)
    await expect(page.locator('.draft-status')).toContainText('另存为')
    await page.clock.fastForward(11000)
    expect(await native.writes()).toEqual(attempted)
  })
}

for (const action of ['另存为', '打开']) {
  test(`原生冲突迟到：等待写入后取消${action}，再次保存仍要求另存`, async ({ page }) => {
    const native = await desktop(page, 'lateConflict')
    await mode(page, draft, both)
    await save(page)
    await resize(page, 475)
    await expectDraft(page, 475)
    const attempts = [manual(320), auto(475)]
    await expect.poll(native.writes).toEqual(attempts)
    const open = action === '打开'
    if (open) page.once('dialog', (dialog) => dialog.accept())
    await page.keyboard.press(open ? 'Control+o' : 'Control+Shift+s')
    await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'true')
    expect(await native.opens()).toBe(0)
    expect(await native.writes()).toEqual(attempts)
    await native.release()
    await idle(page)
    expect(await native.opens()).toBe(open ? 1 : 0)
    if (!open) attempts.push(manual(475))
    await expect(page.locator('.draft-status')).toContainText('另存为')
    await page.keyboard.press('Control+s')
    await expect(page.locator('.notice')).toContainText('另存为')
    await idle(page)
    await page.keyboard.press('Control+z')
    await expect(dirty(page)).toBeVisible()
    await expectDraft(page, 320)
    expect(await native.writes()).toEqual(attempts)
  })
}

test('写入期间关闭自动保存后收到冲突，重开双写只更新草稿', async ({ page }) => {
  const native = await desktop(page, 'lateConflict')
  await mode(page, draft, both)
  await save(page)
  await resize(page, 474)
  await expectDraft(page, 474)
  const attempted = [manual(320), auto(474)]
  await expect.poll(native.writes).toEqual(attempted)
  await mode(page, both, off)
  await native.release()
  await expect(page.locator('.draft-status')).toContainText('另存为')
  await page.keyboard.press('Control+z')
  await expect(width(page)).toHaveValue('320')
  await expect(dirty(page)).toBeVisible()
  await expectDraft(page, 474)
  await mode(page, off, both)
  await expectDraft(page, 320)
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual(attempted)
})

test('另存失败保留未保存状态、原草稿和保存点，重做后仍能双写原项目', async ({ page }) => {
  const native = await desktop(page, 'failAs')
  await save(page)
  await resize(page, 490)
  await expectDraft(page, 490)
  const before = await snapshot(page)
  await page.keyboard.press('Control+Shift+s')
  await expect(page.locator('.notice')).toContainText('目标文件被占用')
  await idle(page)
  await expect(page.locator('header')).toContainText('a.pixproj')
  await expect(dirty(page)).toBeVisible()
  expect(await native.active()).toBe('a')
  expect(archivedWidth(await native.saved())).toBe(320)
  expect(await snapshot(page)).toEqual(before)

  await page.keyboard.press('Control+z')
  await expect(width(page)).toHaveValue('320')
  await expect(dirty(page)).toHaveCount(0)
  await mode(page, draft, both)
  await page.keyboard.press('Control+y')
  await expect(width(page)).toHaveValue('490')
  await expectDraft(page, 490)
  await expect(dirty(page)).toHaveCount(0)
  expect(await native.writes()).toEqual([manual(320), manual(490), auto(490)])
  expect((await snapshot(page))?.blob).toEqual(await native.saved())
})

test('双写在途时 Ctrl+S 等待旧写入，最终文件和保存点属于手动保存的新版本', async ({ page }) => {
  const native = await desktop(page, 'hold')
  await mode(page, draft, both)
  await save(page)
  await resize(page, 500)
  await page.clock.fastForward(2000)
  const pending = [manual(320), auto(500)]
  await expect.poll(native.writes).toEqual(pending)
  await resize(page, 501)
  await page.keyboard.press('Control+s')
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'true')
  await page.keyboard.press('Control+z')
  await page.clock.fastForward(2000)
  await expect(width(page)).toHaveValue('501')
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual(pending)
  await native.release()
  await idle(page)
  await expect(dirty(page)).toHaveCount(0)
  await page.clock.fastForward(11000)
  expect(await native.writes()).toEqual([...pending, manual(501, 'a')])
  expect(archivedWidth(await native.saved())).toBe(501)
  const record = await snapshot(page)
  if (record) expect(record.blob).toEqual(await native.saved())
  await page.keyboard.press('Control+z')
  await expect(width(page)).toHaveValue('500')
  await expect(dirty(page)).toBeVisible()
  await page.keyboard.press('Control+y')
  await expect(width(page)).toHaveValue('501')
  await expect(dirty(page)).toHaveCount(0)
})

// 让真实事务先提交，只暂缓通知保存调度器，精确卡在草稿完成和原生写入之间。
async function holdDraftCommit(page: Page, value: number) {
  const gate = await page.evaluateHandle(() => {
    const gate = { release: null as (() => void) | null }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const request = put.call(this, value, key)
      if (this.name === 'drafts' && key === 'current') {
        IDBObjectStore.prototype.put = put
        const tx = this.transaction
        tx.addEventListener('complete', (event) => {
          event.stopImmediatePropagation()
          gate.release = () => tx.oncomplete?.(event)
        })
      }
      return request
    }
    return gate
  })
  await resize(page, value)
  await page.clock.fastForward(2000)
  await expect.poll(() => gate.evaluate((g) => !!g.release)).toBe(true)
  return () => gate.evaluate((g) => g.release!())
}

for (const [action, key, nextWidth, token] of [
  ['新建', 'Control+n', '1920', null],
  ['打开', 'Control+o', '602', 'v2'],
] as const) {
  test(`草稿在途时确认${action}，放弃的编辑不再写原项目，旧令牌失效`, async ({ page }) => {
    const native = await desktop(page)
    await mode(page, draft, both)
    await save(page)
    const release = await holdDraftCommit(page, 510)
    expect(await native.writes()).toEqual([manual(320)])
    const confirmation = page.waitForEvent('dialog', { timeout: 5000 }).then(async (dialog) => {
      await dialog.accept()
      return dialog.type()
    })
    await page.keyboard.press(key)
    expect(await confirmation).toBe('confirm')
    await release()
    await expect(width(page)).toHaveValue(nextWidth)
    await idle(page)
    await expect(dirty(page)).toHaveCount(0)
    await expect.poll(() => snapshot(page)).toBeNull()
    expect(await native.active()).toBe(token)
    await resize(page, 511)
    await expectDraft(page, 511)
    await expect(dirty(page)).toHaveCount(token ? 0 : 1)
    expect((await snapshot(page))?.name).toBe(token ? '原件2.pixproj' : null)
    expect(await native.writes()).toEqual(token ? [manual(320), auto(511, token)] : [manual(320)])
    expect(archivedWidth(await native.saved())).toBe(320)
  })
}

test('草稿已提交时切到关闭，保留该草稿并取消尚未发出的原生写入', async ({ page }) => {
  const native = await desktop(page)
  await mode(page, draft, both)
  await save(page)
  const release = await holdDraftCommit(page, 515)
  const before = await snapshot(page)
  expect(before && archivedWidth(before.blob)).toBe(515)
  await mode(page, both, off)
  await release()
  await page.clock.fastForward(11000)
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual([manual(320)])
  expect(await snapshot(page)).toEqual(before)
})

test('原生写入在途时关闭自动保存，已排队和后续编辑均不再写入', async ({ page }) => {
  const native = await desktop(page, 'hold')
  await mode(page, draft, both)
  await save(page)
  await resize(page, 520)
  await expectDraft(page, 520)
  const before = await snapshot(page)
  const pending = [manual(320), auto(520)]
  await expect.poll(native.writes).toEqual(pending)
  await resize(page, 521)
  await page.clock.fastForward(2000)
  await mode(page, both, off)
  await native.release()
  await expect.poll(async () => archivedWidth(await native.saved())).toBe(520)
  await expect(width(page)).toHaveValue('521')
  await expect(dirty(page)).toBeVisible()
  await resize(page, 522)
  await page.clock.fastForward(11000)
  await expect(dirty(page)).toBeVisible()
  expect(await native.writes()).toEqual(pending)
  expect(await snapshot(page)).toEqual(before)
})

test(
  '正常计时双写时草稿与项目逐字节相同，保留原图和键盘移动后的图层位置',
  { tag: '@realtime' },
  async ({ page }) => {
    await mode(page, draft, both)
    const image = new PNG({ width: 32, height: 16 })
    image.data.fill(Buffer.from([64, 128, 192, 255]))
    const buffer = PNG.sync.write(image)
    const choosing = page.waitForEvent('filechooser')
    await page.keyboard.press('Control+i')
    await (await choosing).setFiles({ name: '原图.png', mimeType: 'image/png', buffer })
    await expect(field(page, '位置 X')).toHaveValue('960')
    await idle(page)
    const native = await desktop(page)
    await page.keyboard.press('Control+s')
    await expect(page.locator('header')).toContainText('a.pixproj')
    await idle(page)
    await page.keyboard.press('ArrowRight')
    await expect(field(page, '位置 X')).toHaveValue('961')
    await expect(dirty(page)).toBeVisible()
    await expect(dirty(page)).toHaveCount(0, { timeout: 10000 })
    expect(await native.writes()).toEqual([manual(1920), auto(1920)])
    const bytes = await native.saved()
    expect(await snapshot(page)).toMatchObject({ name: 'a.pixproj', version: 2, blob: bytes })
    const entries = decodeArchive(Uint8Array.from(bytes))
    const { project } = parseManifest(entries.get('project.json')!)
    expect(project.layers).toMatchObject([{ name: '原图.png', x: 961 }])
    expect(entries.get('assets/' + project.layers[0].assetId)).toEqual(Uint8Array.from(buffer))
  },
)
