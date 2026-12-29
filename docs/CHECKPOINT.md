# Pixel Studio 2.0 检查点 · 2026-12-29 · 3A 复验通过，3B 动态布局待修

[交接](../HANDOFF.md) · [报告 86](../速读报告/2026-12-29-86-描边开口与缩略图初检.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` `6eb28fb` 后已有六份工作区改动；`c39e680` 已提交内缩描边三文件，本次随记录提交同三文件的取整边界修复。未推送。上轮桌面 `5e3c27f` 的 435 单测、Edge 307 和四组 WebView2 见报告 73–79，桌面无需重跑这四组。
- Windows，Node 24.18，pnpm.cmd 12.16.1，Cargo、Python、Edge。可用 general/explore、Pirten 两款聊天模型，无公开并发上限。默认模型，按文件隔离。本轮 G 只读复验 3A，F 容量探针后只写 `tests/preset-layouts.test.ts`。主线集成、像素、缩略图、文档及全套验收。
- 3A `a5f31d3`、`23071fd`、`6c4b885`、`69a8ad3` 和 `c39e680`。取整修前 9/12、Edge 0/1，修后两套 32/32、Edge 1/1、局部 Lint 和格式通过。G 复验描边 6、6、4 px 与原四项均通过。未接入 UI 或存档。
- 3B 五文件未跟踪：上轮 C `src/core/presetCatalog.ts`、主线 `src/core/presetLayouts.ts`、F 布局单测、新增 `src/ui/PresetThumbnail.tsx`、`tests/preset-thumbnails.spec.ts`。类型、Edge 缩略图 4/4，横竖方 270 款次与动态样本已看。F 查出 22 张漏封面和 78 张默认过窄，接修复、复核和全量 42 文件 312 项等。之后按 [3C](PHASE3.md) 处理引用与存档。
