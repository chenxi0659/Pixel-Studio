// Compiled only into the ci-smoke binary. Exercise the actual Radix menu and React inputs.
;(async () => {
  async function waitFor(read, label) {
    for (let i = 0; i < 100; i++) {
      const value = read()
      if (value) return value
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw Error(label)
  }
  let result
  try {
    const free = await waitFor(
      () => document.querySelector('main[aria-label="启动选择"] button[aria-label="自由画布"]'),
      'startup missing',
    )
    free.click()
    await waitFor(
      () => document.querySelector('canvas.upper-canvas')?.clientWidth,
      'canvas missing',
    )
    const menu = document.querySelector('.ps-preset')
    menu.focus()
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    const preset = await waitFor(
      () =>
        [...document.querySelectorAll('[role=menuitem]')].find((item) =>
          item.textContent.includes('4K'),
        ),
      '4K menu missing',
    )
    preset.click()
    const dimensions = () =>
      ['画布宽度', '画布高度']
        .map((label) => document.querySelector('[aria-label="' + label + '"]')?.value)
        .join('x')
    await waitFor(() => dimensions() === '3840x2160', 'resize failed')
    result = dimensions()
  } catch (error) {
    result = String(error)
  }
  await window.__TAURI_INTERNALS__.invoke('smoke_result', { result })
})()
