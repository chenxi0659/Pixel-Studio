# Pixel Studio 2.0 速读 · 2026-12-29

Windows 离线图片组合与编辑工具，当前程序 0.1.0。Tauri 2 + React 19 + 严格 TypeScript；Zustand 保存项目和历史，Fabric 7 交互，Canvas 2D 离屏导出。

- **阶段**：[阶段 1](docs/PHASE1.md) 与阶段 2A–2C 已验收，最新应用 `fa857e9`，未推送。单测 312、Edge 223、前端和 Windows 构建、隔离 WebView2 冒烟通过。桌面开发版 `src-tauri/target/release/pixel-studio.exe`。
- **已有**：多图导入、裁剪、单图蒙版与打码、文字、标注、自动拼图、项目/恢复、三格式导出。
- **差距**：现有打码附属图片，拼图仍为平铺图层。项目包含原图，选中导出会漏掉未选的遮挡层。
- **下一步**：[2D 迁移与失败回滚修复](速读报告/2026-12-29-31-迁移与失败回滚修复.md)。旧项目重存及恢复像素通过，Edge 专项 11/11，单测 327/327。接全量第 1 片与桌面。
- **开发依据**：[需求矩阵及冲突](docs/UPGRADE_MATRIX.md) · [阶段 1 实施计划](docs/PHASE1.md) · [路线](docs/ROADMAP.md)。
- **入口**：[交接](HANDOFF.md) · [长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [核心](src/core/store.ts) · [合同](src/model.ts) · [画布](src/canvas/engine.ts) · [界面](src/ui/index.tsx)。
