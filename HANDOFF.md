# Pixel Studio 2.0 · 2026-12-29 · 3C 验收结束，3D 开工

[速读](QUICK_READ.md) · [报告 97](速读报告/2026-12-29-97-预设存档验收结束.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
3D：共用预览、取色与导出，验证三种背景、窗口裁切、整体变换、隐藏打码拦截和放大 PNG。编辑器入口留到 3E。

## B. 已完成改动
`main` 接手 `574d39f` 干净，较 `6bd2a2a` 仅文档，应用 `092b9c2`，未推送。3C 已验收。两个 explore 只读分析预览和导出链。

## C. 实测结果
本次 `node .tools/3c-94-check.cjs` 核实 13 批 43 文件 Edge 317/317，无剩余。历史类型、Lint、584 单测、前端构建、Rust fmt 与 24 项、Python 15 项、Tauri 默认构建通过。EXE 未实跑。见[实测](docs/TESTING.md)。

## D. 下一步
1. 接 [3D](docs/PHASE3.md)，从 `src/render.ts`、`src/export` 与 `src/sampler.ts` 实现及验证预设合成，注意背景可超出窗口并集。保留 V3 编辑器门禁。
2. 不复跑 3A–C。新版本另建清单和结果目录，按用例 ID 记录进度。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
