# Pixel Studio 2.0 · 2026-12-29 · 3C 恢复与编辑回归

[速读](QUICK_READ.md) · [报告 95](速读报告/2026-12-29-95-预设恢复和编辑回归.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
阶段 3 预设蒙版。3C 对项目、草稿、子图与背景原图、打码状态、复制和历史做往返与失败隔离。约定见 [3C](docs/PHASE3.md#3c-存档约定)。

## B. 已完成改动
`main` `6b55950` 跨项目粘贴与历史 → `092b9c2` 存档修复 → `6bd2a2a` 补背景角度边界测试，未推送。F/G 已复验，无遗留开发文件。编辑器未开放预设。

## C. 实测结果
类型、Lint、局部格式、584 单测、前端构建、Rust fmt 与 24 项、Python 15 项、Tauri 默认构建通过。Edge `presets`、`recovery`、`color`、`edits` 共 14 文件 99/317 通过，含迁移 11/11。`storage` 和 `art` 中断不计，详见[实测](docs/TESTING.md)。

## D. 下一步
1. 本机 `node .tools/3c-94-check.cjs` 对照 `.tools/3c-94-list.json` 核对 317 个用例 ID 并列出剩余文件。先查 `editor-export` 批是否已完成，仅跑缺项，接导入、图层、历史与像素。优先双 worker。完成 3C 验收后接 3D。
2. 不重做 `ee0abfc` 的模板、探针、构建和 314 项；后续新版本批次另起目录，保留逐项清单。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
