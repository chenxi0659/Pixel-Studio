# Pixel Studio 2.0 速读 · 2026-12-31

Windows 离线图片组合与编辑工具，当前程序 0.1.0。Tauri 2 + React 19 + 严格 TypeScript；Zustand 保存项目和历史，Fabric 7 交互，Canvas 2D 离屏导出。

- **阶段**：[阶段 1](docs/PHASE1.md)、2A–2H、Windows §12.2 和 §12.3、[3A–G](docs/PHASE3.md)、[4A–C](docs/PHASE4_ART.md) 和阶段 5 [离线素材库](README.md#离线素材库)已验收。[报告 62](速读报告/2026-12-30-62-离线素材全量验收通过.md)：832 单测、404 项 Edge、Windows 断网保存重开通过。[阶段 6 导出](速读报告/2026-12-30-66-阶段6导出验收通过.md)已验收，支持真实合成选区和右键分层导出。阶段 7 延期扩展。预设子图新增磁吸，阶段 8 字体及性能进行中。
- **已有**：多图导入、裁剪、单图蒙版与打码、文字、标注、自动拼图、[快速拼图](README.md#快速拼图与多图预设)、项目/恢复、三格式导出。可读 V1–V3，普通项目写 V2，应用预设后写 V3，解除全部预设仍为 V3。请另存保留旧件。
- **打码**：每笔可独立选择、移动、缩放、复制、锁定和隐藏。可见来源含隐藏打码时拦截输出。项目包含原图，选中导出会漏掉未选的遮挡层。
- **当前**：[最新报告及交接](HANDOFF.md)。内置 2,973 张，含 1,880 张 Emoji，可按来源与关键词筛选，支持收藏和本机素材包。请核对所用素材的许可要求，导出不会自动附署名。
- **保存**：默认只写一份本机草稿。双写仅更新已授权且版本和艺术装饰有无均匹配的 V2/V3 文件。跨版、首次加入或去掉全部艺术装饰时请另存。[使用说明](README.md#自动保存与恢复)
- **开发依据**：[需求矩阵及冲突](docs/UPGRADE_MATRIX.md) · [阶段 1 实施计划](docs/PHASE1.md) · [路线](docs/ROADMAP.md)。
- **入口**：[交接](HANDOFF.md) · [长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [核心](src/core/store.ts) · [合同](src/model.ts) · [画布](src/canvas/engine.ts) · [界面](src/ui/index.tsx)。
