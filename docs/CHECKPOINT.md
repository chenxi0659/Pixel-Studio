# Pixel Studio 2.0 检查点 · 2026-12-29 · 3A/3B 通过，3C 开工

[交接](../HANDOFF.md) · [报告 90](../速读报告/2026-12-29-90-预设全量通过与存档约定.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` `6eb28fb` 后已有六份工作区改动；`c39e680`、`42619d1`、`ee0abfc` 已完整收录并修复。当前仅文档随记录提交，未推送。上轮桌面 `5e3c27f` 的 435 单测、Edge 307 和四组 WebView2 见报告 73–79，桌面无需重跑这四组。
- Windows，Node 24.18，pnpm.cmd 12.16.1，Cargo、Python、Edge。可用 general/explore、Pirten 两款聊天模型，无公开并发上限。默认模型，按文件隔离。本轮 G 只读复验 3A，F 容量探针后只写 `tests/preset-layouts.test.ts`。主线集成、像素、缩略图、文档及全套验收。
- 3A `a5f31d3`、`23071fd`、`6c4b885`、`69a8ad3` 和 `c39e680`。取整修前 9/12、Edge 0/1，修后两套 32/32、Edge 1/1、局部 Lint 和格式通过。G 复验描边 6、6、4 px 与原四项均通过。未接入 UI 或存档。
- 3B 上轮 C `src/core/presetCatalog.ts`、主线 `src/core/presetLayouts.ts`、F 布局单测、新增 `src/ui/PresetThumbnail.tsx` 和缩略图测试，补 `presetPartition.ts` 权重溢出和测试。22 张漏封面、78 张首项过窄均先红后绿，F/G 无阻塞。横竖方 270 款次和动态 6 组已看。类型、Lint、格式、494 单测、前端构建、Rust 24、Python 15 通过。
- `ee0abfc` 默认优化 Tauri 构建 `-j 3` 通过，EXE `321E616A…83926F14`，未实跑。`main` 接手 `0792609` 干净，`34dc937` 后仍仅文档，未推送。Edge `.tools/preset-final-` 五批 96 加四批 104 加五批 114，42 文件 314/314。与代码基线对照无差异。3A/3B 无待复跑项。
- 两个 explore 分别只读分析 3C 版本与引用，主线采纳按需 V3、单层所有权、全量重算和画布隔离。[约定与验收](PHASE3.md#3c-存档约定)，未实现。接 [交接 D](../HANDOFF.md#d-下一步)。
