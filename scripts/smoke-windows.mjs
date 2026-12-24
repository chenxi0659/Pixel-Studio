import { spawn } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'

// Use a fresh WebView2 profile and a port allocated to this test instance.
const profile = await mkdtemp(join(tmpdir(), 'pixel-webview-'))
const server = createServer()
await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
const port = server.address().port
await new Promise((resolve) => server.close(resolve))
const endpoint = 'http://127.0.0.1:' + port
const app = spawn(resolve(process.argv[2]), [], {
  windowsHide: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port,
  },
})
let browser
try {
  for (let i = 0; i < 100; i++) {
    if (app.exitCode !== null) throw Error('Editor exited with code ' + app.exitCode)
    const ready = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1000) })
      .then((r) => r.ok)
      .catch(() => false)
    if (ready) {
      browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 })
      break
    }
    await delay(300)
  }
  if (!browser) throw Error('WebView2 did not start')
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 15000 }))
  await expect(page.locator('canvas.upper-canvas')).toBeVisible({ timeout: 15000 })
  await page.getByLabel('尺寸预设').click()
  await page.getByRole('menuitem', { name: /4K/ }).click()
  await expect(page.getByLabel('画布宽度')).toHaveValue('3840')
  await expect(page.getByLabel('画布高度')).toHaveValue('2160')
  console.log('WebView2 loaded the editor and switched to 3840x2160')
} finally {
  app.kill()
  await browser?.close()
}
