# Pixel Studio 2.0 · 2026-12-29 · 3A/3B 桌面构建通过，Edge 96/314

[速读](QUICK_READ.md) · [报告 88](速读报告/2026-12-29-88-桌面构建与恢复回归.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
阶段 3 预设蒙版。3A 修复坐标、处理 G 复核。3B 每组 10 款、共 90 款手工模板，11–100 张动态分区。按实际边界验证唯一性、覆盖、间距和装配，逐组看缩略图。

## B. 已完成改动
`main` 代码 `ee0abfc`，未推送。3A/3B 已提交。G 的拆分描边与权重溢出、F 的漏封面与过窄首项已修，复核无阻塞。README 和完成度矩阵已更新。当前仅临时对象和几何缩略图，未接入编辑器或存档。

## C. 实测结果
类型、Lint、预设格式、Vitest 494（含专项 59）、前端构建、Rust fmt 和 24 项、Python 15 项、默认优化 Tauri 构建通过。已看全部缩略图样本。Edge `.tools/preset-final-` 的 `geometry/art/edits/modes/recovery` 共 13 文件 96/314。见[实测](docs/TESTING.md)。

## D. 下一步
1. 按报告 75、76 的文件分组，只跑剩余 29 文件 218 项：editor、export-*、import-budget、ink、layer-*、marker、opaque、phase2*、phase3-*、picker、png*、privacy、project、sampler、text-placement、tone-composite、tooltip、transform-budget。输出沿用 `.tools/preset-final-<批次>`。
2. 不重做模板检查、复核探针、已过的构建或专项。全量通过后接 [3C](docs/PHASE3.md)。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
