// Private driver for smoke-clipboard-windows.py. Only that runner creates the isolated desktop.
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'
import { enterEditor } from '../tests/enterEditor.ts'

const [port, profile, desktop] = process.argv.slice(2)
if (!/^Pixel[a-f0-9]{32}$/.test(desktop) || !isAbsolute(profile) || process.stdin.isTTY)
  throw Error('Run smoke-clipboard-windows.py to create an isolated test desktop')

const commands = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
async function requireCommand(expected) {
  const line = await Promise.race([commands.next(), delay(6000, null, { ref: false })])
  if (line?.value !== expected) throw Error('Missing or invalid clipboard test authorization')
}
await requireCommand(desktop)

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${Number(port)}`, { timeout: 5000 })
try {
  const session = await browser.newBrowserCDPSession()
  const cmd = await session.send('Browser.getBrowserCommandLine')
  expect(cmd.arguments).toContain(`--pixel-clipboard-test=${desktop}`)
  const dirs = cmd.arguments.filter((arg) => arg.startsWith('--user-data-dir='))
  expect(dirs).toHaveLength(1)
  const folder = dirs[0].slice('--user-data-dir='.length).replaceAll('"', '')
  expect(['EBWebView', '']).toContain(relative(profile, await realpath(folder)))

  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 5000 }))
  page.setDefaultTimeout(8000)
  await page.waitForURL(/^https?:\/\/tauri\.localhost\//)
  await enterEditor(page)
  await expect(page.locator('.ps-shell[aria-busy=false]')).toBeVisible()
  const cdp = await context.newCDPSession(page)
  // A non-interactive window station cannot become the user's foreground window.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await page.evaluate(async () => {
    if (!document.hasFocus() || !isSecureContext || !navigator.clipboard?.write)
      throw Error('WebView2 clipboard unavailable')
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 32
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'red'
    ctx.fillRect(4, 4, 28, 24)
    ctx.fillStyle = 'rgba(0,255,0,0.5)'
    ctx.fillRect(32, 4, 28, 24)
    const data = new DataTransfer()
    const png = await new Promise((resolve) => canvas.toBlob(resolve))
    data.items.add(new File([png], 'clip.png', { type: 'image/png' }))
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  const press = (name, role = 'button') => page.getByRole(role, { name, exact: true }).click()
  await press('文件')
  await press('图片导出设置', 'menuitem')
  await press('JPEG')
  await press('选中对象')
  await press('2×')
  const copy = page.getByRole('button', { name: '复制为 PNG', exact: true })
  await copy.click({ trial: true })
  console.log(`ready ${desktop}`)
  await requireCommand(`copy ${desktop}`)
  await copy.click({ timeout: 1000 })
  // Allow the editor its full 30s clipboard deadline after encoding.
  await expect(page.locator('.notice:visible')).toContainText('已复制到系统剪贴板', {
    timeout: 35000,
  })
  console.log('WebView2: navigator.clipboard.write resolved')
} finally {
  await browser.close()
}
