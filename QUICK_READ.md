# Pixel Studio 2.0 速读 · 2026-12-29

Windows 离线图片组合与编辑工具，当前程序 0.1.0。Tauri 2 + React 19 + 严格 TypeScript；Zustand 保存项目和历史，Fabric 7 交互，Canvas 2D 离屏导出。

- **阶段**：[阶段 1](docs/PHASE1.md) 与阶段 2A–2H 已验收。应用 `169d923`，单测 399、Edge 284、Windows 构建和隔离 WebView2 通过。桌面开发版 `src-tauri/target/release/pixel-studio.exe`。
- **已有**：多图导入、裁剪、单图蒙版与打码、文字、标注、自动拼图、项目/恢复、三格式导出。可读 V1 项目和旧草稿，正常保存写 V2，旧程序无法读取，请另存保留旧件。
- **打码**：每笔可独立选择、移动、缩放、复制、锁定和隐藏。可见来源含隐藏打码时拦截输出。项目包含原图，选中导出会漏掉未选的遮挡层。
- **当前**：[报告 75](速读报告/2026-12-29-75-编辑导出和图层回归.md)。源码 `5e3c27f` 已修复退出重试和暂存失败时的保护。Edge 193/307，桌面 `c0390f0` 尚未更新。冲突时请按 Ctrl+Shift+S 另存到新文件。
- **开发依据**：[需求矩阵及冲突](docs/UPGRADE_MATRIX.md) · [阶段 1 实施计划](docs/PHASE1.md) · [路线](docs/ROADMAP.md)。
- **入口**：[交接](HANDOFF.md) · [长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [核心](src/core/store.ts) · [合同](src/model.ts) · [画布](src/canvas/engine.ts) · [界面](src/ui/index.tsx)。
