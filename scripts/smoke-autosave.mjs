import { Buffer } from 'node:buffer'
import console from 'node:console'
import { expect } from '@playwright/test'
import { decodeArchive } from '../src/project/archive.ts'
import { snapshot } from '../tests/draft-record.ts'

// Called only after the Windows harness verifies the child PID, profile and empty editor.
export async function verifyAutosave(page, original, confirmSave, readOutput, replaceTestProject) {
  const first = 'autosave-a.pixproj'
  const second = 'autosave-b.pixproj'
  const draft = '仅保存恢复数据'
  const off = '关闭自动保存'
  const both = '恢复数据和项目文件'
  const status = page.locator('.draft-status')
  const dirty = page.locator('header').getByText('未保存', { exact: true })
  const position = page.getByLabel('位置 X', { exact: true })
  const timeout = 15000

  function checkArchive(bytes, x) {
    const entries = decodeArchive(bytes)
    const manifest = JSON.parse(Buffer.from(entries.get('project.json')).toString('utf8'))
    expect(manifest).toMatchObject({
      format: 'pixel-studio',
      formatVersion: 2,
      project: { layers: [{ name: 'back.png', x }] },
    })
    const image = entries.get('assets/' + manifest.project.layers[0].assetId)
    expect(original.equals(image), 'Embedded image changed').toBe(true)
  }

  async function changeMode(before, after) {
    await page.getByRole('button', { name: '文件', exact: true }).click()
    await page.getByRole('menuitem', { name: '自动保存设置', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '自动保存设置' })
    await expect(dialog.getByRole('radio', { name: before, exact: true })).toBeChecked()
    await dialog.getByRole('radio', { name: after, exact: true }).check()
    if (after === both) await expect(dialog.getByRole('status')).toContainText(first)
    await dialog.getByRole('button', { name: '应用', exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }

  async function manual(name, x) {
    await page.keyboard.press(name === first ? 'Control+s' : 'Control+Shift+s')
    await confirmSave(name)
    await expect(page.locator('header')).toContainText(name, { timeout })
    await expect(page.locator('.operation')).toHaveCount(0, { timeout })
    await expect(dirty).toHaveCount(0)
    expect(await snapshot(page)).toBeNull()
    const bytes = await readOutput(name)
    checkArchive(bytes, x)
    return bytes
  }

  async function move(key, x) {
    await page.evaluate(() => globalThis.document.activeElement?.blur())
    await page.keyboard.press(key)
    await expect(position).toHaveValue(String(x))
    await expect(dirty).toBeVisible()
  }

  async function paired(name, x) {
    await expect(status).toHaveAttribute('data-kind', 'project', { timeout })
    await expect(dirty).toHaveCount(0)
    const record = await snapshot(page)
    expect(record).toMatchObject({ name, version: 2 })
    const bytes = await readOutput(name)
    checkArchive(bytes, x)
    expect(bytes.equals(Buffer.from(record.blob)), 'Draft and disk differ').toBe(true)
    return bytes
  }

  await expect(position).toHaveValue('960')
  const initial = await manual(first, 960)
  await move('ArrowRight', 961)
  await expect(status).toHaveAttribute('data-kind', 'saved', { timeout })
  const previous = await snapshot(page)
  expect(previous).toMatchObject({ name: first, version: 2 })
  checkArchive(Buffer.from(previous.blob), 961)
  expect(initial.equals(await readOutput(first))).toBe(true)

  await changeMode(draft, off)
  await move('ArrowRight', 962)
  await page.waitForTimeout(2200) // Beyond the normal 1.5 s idle write.
  await expect(status).toContainText('自动保存已关闭')
  expect(await snapshot(page)).toEqual(previous)
  expect(initial.equals(await readOutput(first))).toBe(true)
  console.log('Native disk: manual save, draft-only and disabled modes passed')

  await changeMode(off, both)
  await paired(first, 962)
  await move('Control+z', 961)
  const frozen = await paired(first, 961)
  await manual(second, 961)
  await move('Control+y', 962)
  const latest = await paired(second, 962)
  expect(frozen.equals(await readOutput(first))).toBe(true)
  console.log('Native disk: draft bytes, original image, undo, Save As and redo passed')

  expect(latest.equals(frozen)).toBe(false)
  await replaceTestProject()
  await move('ArrowRight', 963)
  await expect(status).toHaveAttribute('data-kind', /^(error|project)$/, { timeout })
  expect(frozen.equals(await readOutput(second)), 'Overwrote an external replacement').toBe(true)
  await expect(status).toContainText('另存为')
  await expect(dirty).toBeVisible()
  checkArchive(Buffer.from((await snapshot(page)).blob), 963)
  await page.keyboard.press('Control+s')
  await expect(page.locator('.notice')).toContainText('另存为')
  await expect(page.locator('.operation')).toHaveCount(0, { timeout })
  expect(frozen.equals(await readOutput(second))).toBe(true)
  await page.keyboard.press('Control+z')
  await expect(position).toHaveValue('962')
  await expect(dirty).toBeVisible()
  await expect(status).toHaveAttribute('data-kind', 'saved', { timeout })
  checkArchive(Buffer.from((await snapshot(page)).blob), 962)
  expect(frozen.equals(await readOutput(second))).toBe(true)
  console.log('Native disk: external replacement protected, undo retained an unsaved draft')

  // Accept only the editor's discard prompt, without interacting with a native dialog.
  await page.evaluate(() => {
    globalThis.confirm = (message) => message.startsWith('新建将丢弃')
  })
  await page.keyboard.press('Control+n')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  const width = page.getByLabel('画布宽度')
  await width.fill('1024')
  await width.press('Enter')
  await expect(status).toHaveAttribute('data-kind', 'saved', { timeout })
  await expect(dirty).toBeVisible()
  const fresh = await snapshot(page)
  expect(fresh.name).toBeNull()
  const entries = decodeArchive(Buffer.from(fresh.blob))
  expect(
    JSON.parse(Buffer.from(entries.get('project.json')).toString('utf8')).project,
  ).toMatchObject({
    width: 1024,
    layers: [],
  })
  expect(frozen.equals(await readOutput(first))).toBe(true)
  expect(frozen.equals(await readOutput(second))).toBe(true)
  console.log('Native disk: new document retained neither file target')
}
