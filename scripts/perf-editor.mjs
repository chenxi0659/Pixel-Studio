import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { freemem } from 'node:os'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { PNG } from 'pngjs'
import { enterEditor } from '../tests/enterEditor.ts'

// Run from the repo root: node --expose-gc scripts/perf-editor.mjs [source tree] [--collage]
// This uses a new temporary Edge profile and only the PIDs returned by that browser's CDP.
const collage = process.argv.includes('--collage')
const source = process.argv.slice(2).find((arg) => arg !== '--collage')
const root = resolve(source ?? '.')
const reports = resolve('.tools/8perf')
await mkdir(reports, { recursive: true })
process.chdir(root)
const stamp = new Date().toISOString().replaceAll(':', '-')
const log = resolve(reports, stamp + '.json')
const result = { stamp, collage, samples: [], cycles: [], errors: [] }
const mib = (n) => Math.round(n / 1048576)
const ms = (v) => Math.round(v * 10) / 10
function guard(limit = 1536) {
  const free = mib(freemem())
  if (free < limit)
    throw Error('Available memory ' + free + ' MiB below ' + limit + ' MiB. Stopping.')
}
guard(2048)
const server = await createServer({
  cacheDir: resolve(reports, 'vite-cache'),
  server: {
    host: '127.0.0.1',
    port: 15381,
    strictPort: true,
    hmr: false,
    watch: null,
    fs: { allow: [root, resolve(reports, '../../node_modules'), reports] },
  },
})
let browser, meter, sampling, monitorError, pending
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'msedge' })
  result.browser = browser.version()
  const cdp = await browser.newBrowserCDPSession()
  // Sample private committed bytes as well as working set (may double-count shared pages).
  // Reuse one PowerShell process to avoid launching a shell during every rendered frame.
  function startMeter() {
    meter = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'while($line=[Console]::ReadLine()){ $p=Get-Process -Id ([int[]]($line.Split(","))) -ErrorAction SilentlyContinue | Where-Object {$_.ProcessName -eq "msedge"}; $ws=($p | Measure-Object WorkingSet64 -Sum).Sum; $pb=($p | Measure-Object PrivateMemorySize64 -Sum).Sum; [Console]::WriteLine(("{0},{1},{2}" -f $ws,$pb,@($p).Count)) }',
      ],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] },
    )
    const child = meter
    child.stdin.on('error', () => child.stdout.destroy())
    return createInterface({ input: meter.stdout })[Symbol.asyncIterator]()
  }
  let lines = process.platform === 'win32' ? startMeter() : null
  let phase = 'startup'
  async function collect() {
    guard()
    const point = { phase, t: ms(performance.now()), freeMiB: mib(freemem()) }
    if (meter) {
      const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
      const query = processInfo.map((x) => x.id).join(',') + '\n'
      meter.stdin.write(query)
      let { value } = await lines.next()
      if (!value) {
        // A transient sampler exit must not discard a multi-round recording.
        meter.stdin.end()
        lines = startMeter()
        meter.stdin.write(query)
        value = (await lines.next()).value
        point.samplerRestarted = true
      }
      assert(value, 'Edge memory sampler stopped before returning a measurement')
      const [ws, pb, count] = value.split(',').map(Number)
      assert(count && ws && pb, 'Cannot read isolated Edge process memory')
      Object.assign(point, { wsMiB: mib(ws), privateMiB: mib(pb), processes: count })
      if (point.privateMiB > 3072) throw Error('Edge exceeded 3072 MiB private memory')
    }
    result.samples.push(point)
  }
  function sample() {
    pending ??= collect()
      .catch((error) => {
        monitorError = error
      })
      .finally(() => {
        pending = null
      })
    return pending
  }
  async function checkpoint(name) {
    if (monitorError) throw monitorError
    guard()
    await pending
    phase = name
    await sample()
    if (monitorError) throw monitorError
    return result.samples.at(-1)
  }
  const page = await browser.newPage({
    viewport: { width: 1360, height: 840 },
    deviceScaleFactor: 1,
  })
  page.on('pageerror', (e) => result.errors.push(String(e)))
  await page.addInitScript(() => {
    localStorage.setItem('pixel-studio:autosave-mode', 'off')
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.goto('http://127.0.0.1:15381/')
  await enterEditor(page)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const idle = () => expect(page.locator('.operation')).toHaveCount(0)
  await idle()
  await checkpoint('start')
  sampling = setInterval(sample, 250)
  for (let round = 1; round <= (collage ? 10 : 2); round++) {
    const cycle = { round, exports: [] }
    result.cycles.push(cycle)
    // Four distinct, real 3840×2160 images. Leave one original on the board as the output reference.
    await checkpoint(round + ' prepare')
    const files = await page.evaluate(async (round) => {
      const c = document.createElement('canvas')
      c.width = 3840
      c.height = 2160
      const ctx = c.getContext('2d')
      const inputs = []
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#123456'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.fillStyle = '#dc6e23'
        ctx.fillRect(1920, 0, 1920, c.height)
        ctx.fillStyle = '#aabbcc'
        ctx.fillRect(0, 0, 30 * round, 50 + i)
        inputs.push(c.toDataURL('image/png').split(',')[1])
      }
      c.width = c.height = 0
      return inputs
    }, round)
    await checkpoint(round + ' import')
    let start = performance.now()
    const opening = page.waitForEvent('filechooser')
    await page.locator('header').getByText('导入图片').click()
    await (
      await opening
    ).setFiles(
      files.map((s, i) => ({
        name: 'perf-' + i + '.png',
        mimeType: 'image/png',
        buffer: Buffer.from(s, 'base64'),
      })),
    )
    await expect(page.locator('[data-layer]')).toHaveCount(4)
    await idle()
    cycle.importMs = ms(performance.now() - start)
    await checkpoint(round + ' arrange')
    cycle.editMs = await page.evaluate(async () => {
      const { useEditor: e } = await import('/tests/renderer.ts')
      const t = performance.now()
      const old = e.getState().project
      const layer = old.layers[0]
      if (!e.getState().patch(layer.id, { x: layer.x + 80 })) throw Error('Patch failed')
      e.getState().undo()
      if (e.getState().project.layers[0].x !== layer.x) throw Error('Undo failed')
      const copies = Array.from({ length: 296 }, (_, i) => ({
        ...old.layers[i % 4],
        id: crypto.randomUUID(),
        name: 'perf ' + i,
        width: 96,
        height: 54,
        x: 48 + (i % 20) * 96,
        y: 27 + Math.floor(i / 20) * 54,
      }))
      if (!e.getState().add(copies)) throw Error('Append failed')
      return Math.round(performance.now() - t)
    })
    await expect(page.locator('[data-layer]')).toHaveCount(300)
    await delay(900)
    cycle.thumbnails = await page.locator('[data-layer] img').evaluateAll((imgs) => {
      const loaded = imgs.filter((img) => img.naturalWidth)
      return {
        loaded: loaded.length,
        maxWidth: Math.max(0, ...loaded.map((img) => img.naturalWidth)),
      }
    })
    assert(cycle.thumbnails.loaded > 0)
    if (!source) assert(cycle.thumbnails.maxWidth <= 72)
    await checkpoint(round + ' pan')
    const frames = await page.evaluate(async (zoom) => {
      const { useEditor: e } = await import('/tests/renderer.ts')
      const initial = e.getState().view
      const next = () => new Promise((r) => requestAnimationFrame(r))
      const samples = []
      let prev = await next()
      for (let i = 0; i < 72; i++) {
        e.getState().setView({
          ...initial,
          zoom: initial.zoom * (zoom ? 1 + 0.35 * Math.sin(i / 18) : 1),
          x: initial.x + Math.sin(i / 11) * 80,
          y: initial.y + Math.cos(i / 9) * 30,
        })
        const t = await next()
        if (i >= 12) samples.push(t - prev)
        prev = t
      }
      e.getState().setView(initial)
      return samples
    }, collage)
    frames.sort((a, b) => a - b)
    cycle.frameMs = {
      median: ms(frames[29]),
      p95: ms(frames[56]),
      max: ms(frames[59]),
      over50: frames.filter((v) => v > 50).length,
    }
    // Read after timing so GPU readback doesn't change the sampled rendering path.
    cycle.panRed = await page.locator('canvas.lower-canvas').evaluate(async (canvas) => {
      const { useEditor: e } = await import('/tests/renderer.ts')
      const v = e.getState().view
      const ctx = canvas.getContext('2d')
      const red = async (dx) => {
        e.getState().setView({ ...v, x: v.x + dx * v.zoom })
        for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
        return ctx.getImageData(v.x + 72 * v.zoom, v.y + 27 * v.zoom, 1, 1).data[0]
      }
      return [await red(48), await red(0)]
    })
    assert(cycle.panRed[0] < 70 && cycle.panRed[1] > 160, JSON.stringify(cycle.panRed))
    await checkpoint(round + ' save')
    const save = page.waitForEvent('download')
    start = performance.now()
    await page.keyboard.press('Control+s')
    const archive = await save
    const bytes = await readFile(await archive.path())
    cycle.saveMs = ms(performance.now() - start)
    assert.equal(bytes.subarray(0, 2).toString(), 'PK')
    cycle.archiveBytes = bytes.length
    await idle()
    await page.evaluate(async () => {
      const { useEditor: e } = await import('/tests/renderer.ts')
      e.getState().undo()
      const { project, patchMany } = e.getState()
      if (project.layers.length !== 4) throw Error('Batch undo failed')
      patchMany(Object.fromEntries(project.layers.slice(1).map((l) => [l.id, { visible: false }])))
    })
    if (collage) {
      await checkpoint(round + ' reopen')
      page.once('dialog', (dialog) => dialog.accept())
      await page.keyboard.press('Control+n')
      await expect(page.locator('[data-layer]')).toHaveCount(0)
      await idle()
      start = performance.now()
      const chooser = page.waitForEvent('filechooser')
      await page.keyboard.press('Control+o')
      await (
        await chooser
      ).setFiles({ name: 'stress.pixproj', mimeType: 'application/zip', buffer: bytes })
      await expect(page.locator('[data-layer]')).toHaveCount(300)
      await idle()
      cycle.reopenMs = ms(performance.now() - start)
    }
    for (const [name, width, height] of [
      ['4K', 3840, 2160],
      ['8K', 7680, 4320],
    ]) {
      await checkpoint(round + ' ' + name)
      if (name === '8K' && mib(freemem()) < 2048) await delay(3000)
      guard(name === '8K' ? 2048 : 1536)
      await button('导出 PNG').click()
      await button(name).click()
      const pending = page.waitForEvent('download')
      start = performance.now()
      await button('确认导出').click()
      const file = await pending
      const data = await readFile(await file.path())
      const elapsed = ms(performance.now() - start)
      await idle()
      guard()
      verifyOutput(data, width, height)
      // Only release the Node test runner's PNG buffers. Never force GC in Edge.
      globalThis.gc?.()
      cycle.exports.push({ name, elapsed, bytes: data.length })
    }
    await checkpoint(round + ' clear')
    if (!collage) page.once('dialog', (dialog) => dialog.accept())
    await page.keyboard.press('Control+n')
    await expect(page.locator('[data-layer]')).toHaveCount(0)
    await idle()
    await delay(2000)
    const after = await checkpoint(round + ' idle')
    const samples = result.samples.filter((s) => s.phase.startsWith(round + ' '))
    if (meter)
      cycle.memoryMiB = {
        peakPrivate: Math.max(...samples.map((s) => s.privateMiB)),
        afterPrivate: after.privateMiB,
        peakWorkingSet: Math.max(...samples.map((s) => s.wsMiB)),
        afterWorkingSet: after.wsMiB,
      }
    console.log(cycle)
  }
  assert.deepEqual(result.errors, [])
  result.passed = true
} finally {
  clearInterval(sampling)
  await pending
  meter?.stdin.end()
  await browser?.close()
  await server.close()
  await writeFile(log, JSON.stringify(result, null, 2))
  console.log(log)
}

function verifyOutput(data, width, height) {
  const image = PNG.sync.read(data)
  assert.deepEqual([image.width, image.height], [width, height])
  for (const [x, rgb] of collage
    ? [
        [(width * 72) / 3840, [18, 52, 86, 255]],
        [(width * 120) / 3840, [220, 110, 35, 255]],
      ]
    : [
        [width / 4, [18, 52, 86, 255]],
        [(width * 3) / 4, [220, 110, 35, 255]],
      ]) {
    const i = (width * (collage ? (height * 27) / 2160 : height / 2) + x) * 4
    assert.deepEqual([...image.data.subarray(i, i + 4)], rgb)
  }
}
