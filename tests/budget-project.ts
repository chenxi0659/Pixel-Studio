import { expect, type Page } from '@playwright/test'
import { packProject, prepareManifest, type ProjectSnapshot } from '../src/project/pack'
import { createTextLayer } from '../src/text'
import { enterEditor } from './enterEditor'

/** Pad an archive without making the inspector or layer list lay out a huge string. */
export async function openAtLimit(page: Page, { project, files }: ProjectSnapshot, spareBytes = 0) {
  const hidden = createTextLayer(0, 100, 100)
  hidden.visible = false
  hidden.text.content = ''
  const snapshot = { project: { ...project, layers: [hidden, ...project.layers] }, files }
  const remaining = 4 * 1024 * 1024 - spareBytes - prepareManifest(snapshot).byteLength
  hidden.text.content = '字'.repeat(Math.floor(remaining / 3)) + 'x'.repeat(remaining % 3)
  await openArchive(page, await packProject(snapshot), snapshot.project.layers.length)
}

export async function openArchive(page: Page, bytes: Uint8Array, layerCount: number) {
  const buffer = Buffer.from(bytes)
  await page.goto('/')
  await enterEditor(page)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
  await page.getByRole('button', { name: '文件', exact: true }).click()
  const opening = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /打开项目/ }).click()
  await (await opening).setFiles({ name: '预算.pixproj', mimeType: 'application/zip', buffer })
  await expect(page.locator('[data-layer]')).toHaveCount(layerCount)
  await expect(page.locator('.ps-shell')).toHaveAttribute('aria-busy', 'false')
}
