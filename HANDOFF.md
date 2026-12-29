# Pixel Studio 2.0 · 2026-12-29 · Windows §12.3 已验收，接 3A

[速读](QUICK_READ.md) · [报告 79](速读报告/2026-12-29-79-六份图片读回与自动保存验收.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
阶段 3 预设蒙版。3A 先用双图样例验证独立窗口、无穿越、整体等比、拆分坐标，保留现有拼图、单图蒙版、组合和 V1/V2 行为。

## B. 已完成改动
`main` 应用与测试 `5e3c27f`，报告 77 `e0707d2`、78 `da13df3`，无在途代码，未推送。README 已补开启双写时已有编辑的写入行为及草稿边界，架构、矩阵同步。阶段 3 尚未接入程序。

## C. 实测结果
前次 Vitest 435、类型、Lint、构建、Rust fmt/24、Python 模拟 15、Edge 307、Tauri、双写和恢复通过。本次同一 EXE `smoke-windows.mjs`、无选项 `smoke-export-windows.mjs` 通过，含 4K 编辑与六份图片落盘解码。前后 SHA-256 `8E1E5438…EB662B6C`，命令及完整值见[测试](docs/TESTING.md)。

## D. 下一步
1. 按[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §7 和[矩阵](docs/UPGRADE_MATRIX.md) 落 3A 几何合同与单测。父局部窗口、独立图片、稳定背景框；快速移动及八柄缩放均不能穿越邻窗。
2. 对照 `src/render.ts`、`canvas/privacy.ts` 验证拆分前后旋转、翻转、裁剪、蒙版内移与缩放下的原图坐标，不能只用 `fullFrame`。此节点不改存档或加界面。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
