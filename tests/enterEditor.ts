import type { Page } from '@playwright/test'

export async function enterEditor(page: Page) {
  const start = page.getByRole('main', { name: '启动选择', exact: true })
  await start.getByRole('button', { name: '自由画布', exact: true }).click()
  await page.getByLabel('画布工作区', { exact: true }).waitFor()
}
