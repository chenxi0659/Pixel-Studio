import { expect, test } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { presetLayouts } from '../src/core/presetLayouts'
import { PresetThumbnail } from '../src/ui/PresetThumbnail'

const manual = [2, 3, 4, 5, 6, 7, 8, 9, 10]
for (const [width, height, gap, counts] of [
  [1920, 1080, 0, manual],
  [1081, 1921, 13, manual],
  [1201, 1201, 1, manual],
  [1600, 1000, 8, [11, 17, 36, 100]],
  [1024, 768, 160, [22]],
  [1080, 1920, 152, [78]],
] as const) {
  test(`preset thumbnails match the ${width}×${height} window bounds`, async ({ page }, info) => {
    const rows = counts.map((count) => presetLayouts(count, width, height, gap))
    const charts = rows.map((layouts, index) =>
      createElement(
        'section',
        { key: counts[index] },
        `${counts[index]} 张`,
        ...layouts.map((layout) =>
          createElement(
            'figure',
            { key: layout.id },
            createElement(PresetThumbnail, { layout, width, height }),
            createElement('figcaption', null, layout.name),
          ),
        ),
      ),
    )
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { --panel: #202126; background: var(--panel); color: #ededef; font: 13px 'Microsoft YaHei UI', sans-serif }
      section { display: grid; grid-template-columns: 56px repeat(10, 1fr); gap: 10px; align-items: center; margin: 16px 0 }
      figure { margin: 0; text-align: center }
      svg { display: block; height: 104px; color: #b0aaff; margin-bottom: 4px }
    </style>${renderToStaticMarkup(charts)}`)

    const chartsOnPage = page.getByRole('img')
    const layouts = rows.flat()
    await expect(chartsOnPage).toHaveCount(counts === manual ? 90 : layouts.length)
    const displayed = await chartsOnPage.evaluateAll(
      (charts, { width, height }) =>
        charts.map((chart) => {
          const board = chart.getBoundingClientRect()
          const scale = Math.min(board.width / width, board.height / height)
          const x = board.left + (board.width - width * scale) / 2
          const y = board.top + (board.height - height * scale) / 2
          return {
            name: chart.getAttribute('aria-label'),
            frames: Array.from(chart.querySelectorAll('rect'), (rect) => {
              const box = rect.getBoundingClientRect()
              return {
                left: Math.round((box.left - x) / scale),
                top: Math.round((box.top - y) / scale),
                right: Math.round((box.right - x) / scale),
                bottom: Math.round((box.bottom - y) / scale),
              }
            }),
          }
        }),
      { width, height },
    )
    expect(displayed).toEqual(
      layouts.map(({ name, slots }) => ({ name, frames: slots.map((s) => s.frame) })),
    )
    await page.screenshot({ path: info.outputPath(`layouts-${width}.png`), fullPage: true })
  })
}
