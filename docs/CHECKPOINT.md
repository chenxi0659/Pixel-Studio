# Pixel Studio 2.0 检查点 · 2026-12-29 · 3C 版本与预算

[交接](../HANDOFF.md) · [报告 91](../速读报告/2026-12-29-91-预设版本与容量边界.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` `fcf51ac` → `489eef2`，未推送。A 负责 `src/core/copyLayers.ts` 和 `src/core/copyPresets.test.ts`，F 负责 `tests/preset-archive.test.ts`，三文件未提交。F2 的 `tests/preset-budget.test.ts` 已集成。桌面 `5e3c27f` 的四组 WebView2 见报告 73–79，无需重跑。
- Windows，Node 24.18，pnpm.cmd 12.16.1，Cargo、Python、Edge。可用 general/explore、Pirten 两款聊天模型，无公开并发上限。默认模型，按文件隔离。本轮 G 只读复验 3A，F 容量探针后只写 `tests/preset-layouts.test.ts`。主线集成、像素、缩略图、文档及全套验收。
- 3A `a5f31d3`、`23071fd`、`6c4b885`、`69a8ad3` 和 `c39e680`。取整修前 9/12、Edge 0/1，修后两套 32/32、Edge 1/1、局部 Lint 和格式通过。G 复验描边 6、6、4 px 与原四项均通过。未接入 UI 或存档。
- 3B 上轮 C `src/core/presetCatalog.ts`、主线 `src/core/presetLayouts.ts`、F 布局单测、新增 `src/ui/PresetThumbnail.tsx` 和缩略图测试，补 `presetPartition.ts` 权重溢出和测试。22 张漏封面、78 张首项过窄均先红后绿，F/G 无阻塞。横竖方 270 款次和动态 6 组已看。类型、Lint、格式、494 单测、前端构建、Rust 24、Python 15 通过。
- `ee0abfc` 默认优化 Tauri 构建 `-j 3` 通过，EXE `321E616A…83926F14`，未实跑。`main` 接手 `0792609` 干净，`34dc937` 后仍仅文档，未推送。Edge `.tools/preset-final-` 五批 96 加四批 104 加五批 114，42 文件 314/314。与代码基线对照无差异。3A/3B 无待复跑项。
- 两个 explore 分别只读分析 3C 版本与引用。主线 `schema/manifest/pack/budget` 接入按需 V3、单层所有权、全量重算；`prepareProject(bytes,'editor')` 在解码前拒绝 V3，普通项目沿用 V2。六套单测 81、预算 13，迁移 10/11 后单独复跑 1/1；实际 Worker、历史及全量未验。接 [交接 D](../HANDOFF.md#d-下一步)。
