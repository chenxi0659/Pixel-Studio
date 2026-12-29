# Pixel Studio 2.0 检查点 · 2026-12-29 · 3A 拆分内缩图，3B 联测

[交接](../HANDOFF.md) · [报告 85](../速读报告/2026-12-29-85-内缩描边与候选续接.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` 3A `a5f31d3`、`23071fd`，报告 81 已补交 `bc35669`，未推送。桌面 `5e3c27f`，本机 `src-tauri/target/release/pixel-studio.exe` 前后 SHA-256 均为 `8E1E5438…EB662B6C`。
- Windows、Node、pnpm.cmd、Cargo、Python、WebView2；general/explore、Pirten 两款聊天模型，无公开并发上限。共享目录只读分析：G 核对三档与授权说明，A/B 评估父级与窗口几何；C/E 分析 UI、归档和最近项目。主线独占文档与原生验收。
- 既有类型、Lint、前端和桌面构建、Vitest 435、Rust 24、Python 15、Edge 307、双写与恢复通过。本轮同一 EXE 4K 编辑与六份图片真实保存读回通过。README、ARCHITECTURE 和 UPGRADE_MATRIX 已同步。未测 Unix 和大项目耗时；最终校验到系统替换有短暂竞争窗口。
- 3A：主线 `model.ts`、`core/preset.ts` 与装配和像素测试，B 仅写 `core/presetFrames.ts`，F 仅写 `tests/preset-frames.test.ts`，已验 23 项和百窗万次编辑。类型、Lint、格式、构建、Vitest 458、Edge 新增 1 通过。接 G 复核和修复，随后 3B 模板。未接入界面、项目及持久化。
- `8972936` 复现，`6c4b885` 已修大角度：24 单测和 Edge 1 通过，G 复核中。主线查过基线和暂存区。本轮 Windows、Node 24.18、pnpm.cmd 12.16.1；general/explore，Pirten 两款聊天模型，无公开并发上限，均用默认模型。
- `69a8ad3` G 提出的四处边界均先红后绿：专项 24/28 → 28/28，Edge 1/1 含描边、圆角、阴影。装饰像素取整、超限拒绝。G 复验中。
- `main` `6eb28fb` 已含 B 分区。接手的六文件中，3A `preset.ts`、`tests/preset.test.ts`、`tests/preset.spec.ts` 随本记录提交，拆分按父级和还原后两轴的最小倍率缩装饰。3B `src/core/presetCatalog.ts`、`src/core/presetLayouts.ts`、`tests/preset-layouts.test.ts` 未跟踪待集成。未推送。
- 本轮复核环境同上；主线独占改动，默认模型 general G、F 分别只读复验 3A 和探测 3B。类型、六文件格式、单测 47、Edge 1 通过。接横竖方各 90 款缩略图和动态样本，按实际结果修复、全量验收。未接 UI、存档。
