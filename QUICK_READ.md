# Pixel Studio 2.0 速读 · 2026-12-29

Windows 离线图片组合与编辑工具，当前程序 0.1.0。Tauri 2 + React 19 + 严格 TypeScript；Zustand 保存项目和历史，Fabric 7 交互，Canvas 2D 离屏导出。

- **阶段**：2.0 阶段 1A `f9660a7`、1B `c5c12d5`、1C `ce120af` 已验收，均未推送。1C 保留临时工具返回前的图片属性标签，跨折叠恢复，换图和换项目重置；Vitest 200、Edge 176、Rust 11、前端与桌面冒烟通过。
- **已有**：多图导入、裁剪、单图蒙版与打码、文字、标注、自动拼图、项目/恢复、三格式导出。
- **差距**：现有打码附属图片，拼图仍为平铺图层。项目包含原图，选中导出会漏掉未选的遮挡层。
- **在做与下一步**：1D `ec9ad72`、1E `44ec6fa`、1F `4202fac`，全量[前两片 71 项通过](速读报告/2026-12-29-07-全量前两片.md)，接第 3 片和最终桌面。10,000 层继续复制可能无法保存，先撤销，后续补预算保护。
- **开发依据**：[需求矩阵及冲突](docs/UPGRADE_MATRIX.md) · [阶段 1 实施计划](docs/PHASE1.md) · [路线](docs/ROADMAP.md)。
- **入口**：[交接](HANDOFF.md) · [长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [核心](src/core/store.ts) · [合同](src/model.ts) · [画布](src/canvas/engine.ts) · [界面](src/ui/index.tsx)。
