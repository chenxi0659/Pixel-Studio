# Pixel Studio 2.0 速读 · 2026-12-30

Windows 离线图片组合与编辑工具，当前程序 0.1.0。Tauri 2 + React 19 + 严格 TypeScript；Zustand 保存项目和历史，Fabric 7 交互，Canvas 2D 离屏导出。

- **阶段**：[阶段 1](docs/PHASE1.md)、2A–2H、Windows §12.2 和 §12.3、[3A–G](docs/PHASE3.md) 已验收。接阶段 4 艺术拼贴。
- **已有**：多图导入、裁剪、单图蒙版与打码、文字、标注、自动拼图、[快速拼图](README.md#快速拼图与多图预设)、项目/恢复、三格式导出。可读 V1–V3，普通项目写 V2，应用预设后写 V3，解除全部预设仍为 V3。请另存保留旧件。
- **打码**：每笔可独立选择、移动、缩放、复制、锁定和隐藏。可见来源含隐藏打码时拦截输出。项目包含原图，选中导出会漏掉未选的遮挡层。
- **当前**：[报告 35](速读报告/2026-12-30-35-艺术拼贴重排开工.md) · [最新交接](HANDOFF.md)。[4A 重排](docs/PHASE4_ART.md)开发中。上版[启动选择](README.md#启动选择)和最近项目通过 Windows 重启专项，694 项单测、双构建及 Edge 377 项通过。桌面索引被占用时可手动打开项目。
- **保存**：默认只写一份本机草稿。开启双写时已有的未保存修改也会写入获授权的同版本 V2 或 V3 原件。跨版请另存。[使用说明](README.md#自动保存与恢复)
- **开发依据**：[需求矩阵及冲突](docs/UPGRADE_MATRIX.md) · [阶段 1 实施计划](docs/PHASE1.md) · [路线](docs/ROADMAP.md)。
- **入口**：[交接](HANDOFF.md) · [长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [核心](src/core/store.ts) · [合同](src/model.ts) · [画布](src/canvas/engine.ts) · [界面](src/ui/index.tsx)。
