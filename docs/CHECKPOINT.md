# Pixel Studio 2.0 检查点 · 2026-12-29 · 3A 窗口几何开工

[交接](../HANDOFF.md) · [报告 80](../速读报告/2026-12-29-80-预设窗口几何开工.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` 3A 基线 `9dddecf`，未推送。桌面 `5e3c27f`，本机 `src-tauri/target/release/pixel-studio.exe` 前后 SHA-256 均为 `8E1E5438…EB662B6C`。
- Windows、Node、pnpm.cmd、Cargo、Python、WebView2；general/explore、Pirten 两款聊天模型，无公开并发上限。共享目录只读分析：G 核对三档与授权说明，A/B 评估父级与窗口几何；C/E 分析 UI、归档和最近项目。主线独占文档与原生验收。
- 既有类型、Lint、前端和桌面构建、Vitest 435、Rust 24、Python 15、Edge 307、双写与恢复通过。本轮同一 EXE 4K 编辑与六份图片真实保存读回通过。README、ARCHITECTURE 和 UPGRADE_MATRIX 已同步。未测 Unix 和大项目耗时；最终校验到系统替换有短暂竞争窗口。
- 3A 在途：主线 `model.ts` 新增纯类型，B 仅写 `core/presetFrames.ts`，F 仅写 `tests/preset-frames.test.ts`，未验收。接主线装配、缩放、拆分和实测。验证贴边、连续碰撞、背景稳定、拆分后同源点误差 ≤1e-6。未接入界面、项目及持久化。
