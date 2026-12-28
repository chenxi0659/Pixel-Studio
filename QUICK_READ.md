# Pixel Studio 2.0 速读 · 2026-12-28

Windows 离线图片组合与编辑工具，当前程序 0.1.0。Tauri 2 + React 19 + 严格 TypeScript；Zustand 保存项目和历史，Fabric 7 交互，Canvas 2D 离屏导出。

- **阶段**：2.0 首次接管，审查中。旧 Phase 4 已交付，原压力测试排到新路线性能验收。
- **已有**：多图导入、裁剪、单图蒙版与打码、文字、标注、自动拼图、项目/恢复、三格式导出。
- **差距**：现有打码附属图片，拼图仍为平铺图层，文字工具直接创建。项目包含原图，选中导出会漏掉未选的遮挡层。
- **在做与下一步**：核对代码与实测，出需求矩阵及阶段 1 计划后直接开发一个最小交互修复。
- **入口**：[交接](HANDOFF.md) · [长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [核心](src/core/store.ts) · [合同](src/model.ts) · [画布](src/canvas/engine.ts) · [界面](src/ui/index.tsx)。
