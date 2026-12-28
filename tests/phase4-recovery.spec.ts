import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import type { Draft } from '../src/project/draftStorage'

const status = (page: Page) => page.locator('.draft-status')
const dirty = (page: Page) => page.locator('header').getByText('未保存', { exact: true })
const layers = (page: Page) => page.locator('[data-layer] .ps-name')
const position = (page: Page) => page.getByLabel('位置 X', { exact: true })
const choose = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
const saved = (page: Page) => expect(status(page)).toContainText('草稿已保存', { timeout: 10000 })
const color = [64, 128, 192, 255]

async function importImage(page: Page, name: string) {
  const image = new PNG({ width: 96, height: 64 })
  image.data.fill(Buffer.from(color))
  const opening = page.waitForEvent('filechooser')
  await page.locator('header').getByText('导入图片').click()
  await (await opening).setFiles({ name, mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await expect(layers(page)).toHaveText(name)
  await expect(dirty(page)).toBeVisible()
}

async function move(page: Page, value: number) {
  const input = position(page)
  await input.fill(String(value))
  await input.press('Enter')
  await input.blur()
  await expect(input).toHaveValue(String(value))
}

async function pixels(page: Page) {
  const pending = page.waitForEvent('download')
  await page.locator('header').getByText('导出 PNG').click()
  const image = PNG.sync.read(await readFile(await (await pending).path()))
  expect([image.width, image.height]).toEqual([1920, 1080])
  return image.data
}

async function downloadProject(page: Page) {
  const pending = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const download = await pending
  expect(download.suggestedFilename()).toMatch(/\.pixproj$/)
  expect(await download.failure()).toBeNull()
  await expect(page.locator('.operation')).toHaveCount(0)
  await expect(dirty(page)).toBeVisible()
  return download
}

async function openProject(page: Page, buffer: Buffer) {
  const choosing = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (await choosing).setFiles({ name: '新项目.pixproj', mimeType: 'application/zip', buffer })
  await expect(page.locator('.operation')).toHaveCount(0)
}

function snapshot(page: Page, action: 'read' | 'corrupt' = 'read') {
  return page.evaluate(async (action) => {
    const record = await new Promise<Draft | undefined>((resolve, reject) => {
      const open = indexedDB.open('pixel-studio')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const database = open.result
        const mode = action === 'read' ? 'readonly' : 'readwrite'
        const transaction = database.transaction('drafts', mode)
        database.close()
        const store = transaction.objectStore('drafts')
        const read = store.get('current') as IDBRequest<Draft | undefined>
        read.onsuccess = () => {
          if (action === 'corrupt' && read.result) {
            read.result.blob = new Blob(['broken archive'])
            store.put(read.result, 'current')
          }
        }
        transaction.onabort = () => reject(transaction.error)
        transaction.oncomplete = () => resolve(read.result)
      }
    })
    if (!record) return null
    return { ...record, blob: Array.from(new Uint8Array(await record.blob.arrayBuffer())) }
  }, action)
}

async function seed(page: Page) {
  await page.goto('/')
  await importImage(page, '原图.png')
  await move(page, 720)
  await saved(page)
  const draft = await snapshot(page)
  if (!draft) throw Error('草稿状态显示成功，但 IndexedDB 中没有草稿')
  return draft
}

async function restore(page: Page, expectedPosition: number, layerName = '原图.png') {
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(layers(page)).toHaveCount(0)
  await choose(page, '恢复草稿')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(dirty(page)).toBeVisible()
  await expect(layers(page)).toHaveText(layerName)
  await layers(page).click()
  await expect(position(page)).toHaveValue(String(expectedPosition))
}

async function restoreInNewWindow(page: Page) {
  const fresh = await page.context().newPage()
  await fresh.goto('/')
  await restore(fresh, 720)
}

async function newProject(page: Page) {
  page.once('dialog', (dialog) => dialog.accept())
  await page.keyboard.press('Control+n')
  await expect(layers(page)).toHaveCount(0)
  await expect(dirty(page)).toHaveCount(0)
}

function holdNextDraftOpen() {
  const original = IDBFactory.prototype.open
  IDBFactory.prototype.open = function (...args) {
    const request = original.apply(this, args)
    if (args[0] !== 'pixel-studio') return request
    IDBFactory.prototype.open = original
    request.addEventListener('success', (event) => {
      event.stopImmediatePropagation()
      window.addEventListener('release-open', () => request.onsuccess?.(event), { once: true })
      document.documentElement.dataset.openHeld = 'yes'
    })
    return request
  }
}

function releaseDraftOpen() {
  window.dispatchEvent(new Event('release-open'))
}

test('a Worker draft survives browser download and reload with editable, identical pixels', async ({
  page,
}) => {
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  const draft = await seed(page)
  expect(workers).toContainEqual(expect.stringContaining('draft.worker'))
  const before = await pixels(page)
  const center = (540 * 1920 + 720) * 4
  expect([...before.subarray(center, center + 4)]).toEqual(color)

  await downloadProject(page)
  expect(await snapshot(page)).toEqual(draft)

  await page.reload()
  await restore(page, 720)
  expect((await pixels(page)).equals(before)).toBe(true)
  await move(page, 960)
  expect((await pixels(page))[center + 3]).toBe(0)
  await page.keyboard.press('Control+z')
  await expect(position(page)).toHaveValue('720')
  await expect(dirty(page)).toBeVisible()
})

test('keeping a valid draft protects it from later edits in the skipped session', async ({
  page,
}) => {
  await page.clock.install()
  const draft = await seed(page)
  await page.reload()
  await choose(page, '保留草稿')
  await expect(status(page)).toContainText('已保留原草稿')
  await expect(layers(page)).toHaveCount(0)
  await importImage(page, '其他编辑.png')
  await page.clock.fastForward(2000)
  await expect(status(page)).toContainText('已保留原草稿')
  expect(await snapshot(page)).toEqual(draft)
  const other = await page.context().newPage()
  await other.goto('/')
  await expect(other.getByRole('dialog')).toBeVisible()
  await choose(other, '丢弃草稿')
  await other.keyboard.press('Escape')
  await expect(other.getByRole('button', { name: '丢弃草稿', exact: true })).toBeVisible()
  await other.keyboard.press('Escape')
  await expect(status(other)).toContainText('已保留原草稿')
  expect(await snapshot(other)).toEqual(draft)
  await restoreInNewWindow(page)
})

test('cancelled and invalid opens preserve the draft; a successful switch retires it', async ({
  page,
}) => {
  const draft = await seed(page)
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.keyboard.press('Control+o')
  await expect(page.locator('.operation')).toHaveCount(0)
  expect(await snapshot(page)).toEqual(draft)

  page.once('dialog', (dialog) => dialog.accept())
  await openProject(page, Buffer.from([1, 2, 3]))
  await expect(position(page)).toHaveValue('720')
  await expect(dirty(page)).toBeVisible()
  expect(await snapshot(page)).toEqual(draft)
  page.once('dialog', (dialog) => dialog.accept())
  await openProject(page, Buffer.from(draft.blob))
  await expect(dirty(page)).toHaveCount(0)
  expect(await snapshot(page)).toBeNull()
  await layers(page).click()
  await move(page, 960)
  await saved(page)
  expect((await snapshot(page))?.name).toBe('新项目.pixproj')
  await page.reload()
  await restore(page, 960)
})

test('a new draft survives the prior project write and cleanup', async ({ page }) => {
  await page.clock.install()
  const draft = await seed(page)
  await page.evaluate(holdNextDraftOpen)
  await move(page, 840)
  await page.clock.fastForward(2000)
  await expect(page.locator('html')).toHaveAttribute('data-open-held', 'yes')
  await expect(status(page)).toHaveAttribute('data-kind', 'saving')

  await newProject(page)
  await importImage(page, '新画板.png')
  await move(page, 1080)
  await page.clock.fastForward(2000)
  await expect(status(page)).toHaveAttribute('data-kind', 'pending')
  expect(await snapshot(page)).toEqual(draft)

  await page.evaluate(releaseDraftOpen)
  await saved(page)
  await page.reload()
  await restore(page, 1080, '新画板.png')
})

test('a stalled startup read releases the lock and ignores its late result', async ({ page }) => {
  const draft = await seed(page)
  await page.clock.install()
  await page.addInitScript(holdNextDraftOpen)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-open-held', 'yes')
  await page.clock.fastForward(11000)
  await expect(status(page)).toContainText('检查草稿超时')
  await importImage(page, '继续编辑.png')
  await page.evaluate(releaseDraftOpen)
  await restoreInNewWindow(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(layers(page)).toHaveText('继续编辑.png')
  expect(await snapshot(page)).toEqual(draft)
})

test('storage access denied leaves a usable editor without claiming autosave', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined })
  })
  await page.goto('/')
  await expect(status(page)).toContainText('本地草稿不可用')
  await importImage(page, '手动保存.png')
  await expect(status(page)).toContainText('请手动保存')
  await expect(dirty(page)).toBeVisible()
})

test('a corrupt archive never loads and only confirmed discard removes it', async ({ page }) => {
  await seed(page)
  const corrupt = await snapshot(page, 'corrupt')
  await page.reload()
  await choose(page, '恢复草稿')
  await expect(page.getByRole('dialog')).toContainText('恢复失败')
  await expect(layers(page)).toHaveCount(0)
  await expect(dirty(page)).toHaveCount(0)
  await choose(page, '丢弃草稿')
  await expect(page.getByRole('button', { name: '确认丢弃', exact: true })).toBeVisible()
  expect(await snapshot(page)).toEqual(corrupt)
  await choose(page, '确认丢弃')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await snapshot(page)).toBeNull()
  await importImage(page, '重新开始.png')
  await saved(page)
  expect(await snapshot(page)).not.toBeNull()
})

test('a second window can save manually without replacing or clearing the owner draft', async ({
  page,
  context,
}) => {
  await page.clock.install()
  const owner = await context.newPage()
  const draft = await seed(owner)
  await page.goto('/')
  await expect(status(page)).toHaveAttribute('data-kind', 'error')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await importImage(page, '第二窗口.png')
  await page.clock.fastForward(2000)
  await expect(status(page)).toHaveAttribute('data-kind', 'error')
  expect(await snapshot(page)).toEqual(draft)
  const download = await downloadProject(page)
  expect(await snapshot(page)).toEqual(draft)
  await page.keyboard.press('Control+z')
  await expect(dirty(page)).toHaveCount(0)
  await expect(layers(page)).toHaveCount(0)
  expect(await snapshot(owner)).toEqual(draft)
  await openProject(page, await readFile(await download.path()))
  await expect(layers(page)).toHaveText('第二窗口.png')
  await expect(dirty(page)).toHaveCount(0)
  expect(await snapshot(owner)).toEqual(draft)
  await owner.close()
  await restoreInNewWindow(page)
})

test('an aborted discard keeps recovery exclusive and a blocked window cannot take over', async ({
  page,
  context,
}) => {
  await page.clock.install()
  const draft = await seed(page)
  await page.reload()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '保留草稿' })).toBeFocused()
  await choose(page, '丢弃草稿')
  await page.evaluate(() => {
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      const request = remove.call(this, key)
      if (this.name === 'drafts' && key === 'current') {
        IDBObjectStore.prototype.delete = remove
        request.addEventListener('success', () => this.transaction.abort())
      }
      return request
    }
  })
  await choose(page, '确认丢弃')
  await expect(dialog.getByRole('alert')).toContainText('未能删除草稿')
  expect(await snapshot(page)).toEqual(draft)

  const other = await context.newPage()
  await other.goto('/')
  await expect(status(other)).toContainText('其他窗口正在使用草稿')
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await restore(page, 720)
  await move(page, 1080)
  await saved(page)
  const updated = await snapshot(page)
  expect(updated).not.toBeNull()
  await page.close()

  await importImage(other, '独立编辑.png')
  await other.clock.fastForward(2000)
  await expect(status(other)).toContainText('请手动保存')
  expect(await snapshot(other)).toEqual(updated)
  await newProject(other)
  await other.clock.fastForward(2000)
  expect(await snapshot(other)).toEqual(updated)
  await other.reload()
  await restore(other, 1080)
})

test('a rejected Web Lock request leaves the saved draft available to a new window', async ({
  page,
}) => {
  await page.clock.install()
  const draft = await seed(page)
  await page.addInitScript(() => {
    navigator.locks.request = async () => {
      throw new DOMException('Lock access denied', 'SecurityError')
    }
  })
  await page.reload()
  await expect(status(page)).toHaveAttribute('data-kind', 'error')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await importImage(page, '手动保存.png')
  await page.clock.fastForward(2000)
  await downloadProject(page)
  expect(await snapshot(page)).toEqual(draft)
  await restoreInNewWindow(page)
})

for (const [fault, message] of [
  ['quota', '自动保存失败，本地空间不足'],
  ['abort after put success', '自动保存失败，请手动保存项目'],
] as const) {
  test(`${fault} preserves the previous draft and the next edit retries`, async ({ page }) => {
    const draft = await seed(page)
    await page.evaluate((fault) => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
        if (this.name !== 'drafts' || key !== 'current') return put.call(this, value, key)
        IDBObjectStore.prototype.put = put
        if (fault === 'quota') throw new DOMException('Quota exceeded', 'QuotaExceededError')
        const request = put.call(this, value, key)
        request.addEventListener('success', () => this.transaction.abort())
        return request
      }
    }, fault)
    await move(page, 840)
    await expect(status(page)).toContainText(message, { timeout: 10000 })
    await expect(dirty(page)).toBeVisible()
    await expect(position(page)).toHaveValue('840')
    expect(await snapshot(page)).toEqual(draft)
    await move(page, 1080)
    await saved(page)
    await page.reload()
    await restore(page, 1080)
  })
}
