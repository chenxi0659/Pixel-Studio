# Pixel Studio 2.0 检查点 · 2026-12-29 · 3A 复核修复，3B 分区器

[交接](../HANDOFF.md) · [报告 84](../速读报告/2026-12-29-84-擦角与缩放拆分修复.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` 3A `a5f31d3`、`23071fd`，报告 81 已补交 `bc35669`，未推送。桌面 `5e3c27f`，本机 `src-tauri/target/release/pixel-studio.exe` 前后 SHA-256 均为 `8E1E5438…EB662B6C`。
- Windows、Node、pnpm.cmd、Cargo、Python、WebView2；general/explore、Pirten 两款聊天模型，无公开并发上限。共享目录只读分析：G 核对三档与授权说明，A/B 评估父级与窗口几何；C/E 分析 UI、归档和最近项目。主线独占文档与原生验收。
- 既有类型、Lint、前端和桌面构建、Vitest 435、Rust 24、Python 15、Edge 307、双写与恢复通过。本轮同一 EXE 4K 编辑与六份图片真实保存读回通过。README、ARCHITECTURE 和 UPGRADE_MATRIX 已同步。未测 Unix 和大项目耗时；最终校验到系统替换有短暂竞争窗口。
- 3A：主线 `model.ts`、`core/preset.ts` 与装配和像素测试，B 仅写 `core/presetFrames.ts`，F 仅写 `tests/preset-frames.test.ts`，已验 23 项和百窗万次编辑。类型、Lint、格式、构建、Vitest 458、Edge 新增 1 通过。接 G 复核和修复，随后 3B 模板。未接入界面、项目及持久化。
- `8972936` 复现，`6c4b885` 已修大角度：24 单测和 Edge 1 通过，G 复核中。主线查过基线和暂存区。本轮 Windows、Node 24.18、pnpm.cmd 12.16.1；general/explore，Pirten 两款聊天模型，无公开并发上限，均用默认模型。
- `69a8ad3` G 提出的四处边界均先红后绿：专项 24/28 → 28/28，Edge 1/1 含描边、圆角、阴影。装饰像素取整、超限拒绝。G 复验中。
- 3B 工作区按文件隔离：B `src/core/presetPartition.ts` 及本模块单测随记录提交，4 项通过。F `tests/preset-layouts.test.ts` 14 项待集成，缺模块导致类型失败；C `src/core/presetCatalog.ts` 手工目录在途。主线接动态候选、缩略图与[验收](PHASE3.md)，未推送。
