# Pixel Studio 2.0 · 2026-12-29 · 3A/3B Edge 200/314

[速读](QUICK_READ.md) · [报告 89](速读报告/2026-12-29-89-预设编辑与图层回归.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
阶段 3 预设蒙版。3A 修复坐标、处理 G 复核。3B 每组 10 款、共 90 款手工模板，11–100 张动态分区。按实际边界验证唯一性、覆盖、间距和装配，逐组看缩略图。

## B. 已完成改动
`main` 代码 `ee0abfc`，未推送。3A/3B 已提交。G 的拆分描边与权重溢出、F 的漏封面与过窄首项已修，复核无阻塞。README 和完成度矩阵已更新。当前仅临时对象和几何缩略图，未接入编辑器或存档。

## C. 实测结果
报告 88 的构建、494 单测、Rust 24、Python 15、缩略图和 Edge 96 仍有效。`.tools/preset-final-` 新增 `context`、`editor-export-verified`、`import-refs-verified`、`style-verified` 104 项，合计 26 文件 200/314。见[实测](docs/TESTING.md)。

## D. 下一步
1. 仅余报告 76 的 16 文件 114 项：phase2-independent、phase2、phase3-regressions、phase3-text、picker、png*、privacy、project、sampler、text-placement、tone-composite、tooltip、transform-budget。沿用 `.tools/preset-final-<批次>`，另用 `PLAYWRIGHT_JSON_OUTPUT_FILE` 与 `--reporter=dot,json` 留清单。
2. 不重做模板检查、复核探针、已过的构建或专项。全量通过后接 [3C](docs/PHASE3.md)。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
