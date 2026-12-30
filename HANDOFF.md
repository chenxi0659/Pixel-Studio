# Pixel Studio 2.0 · 2026-12-30 · 3F 接回审查修复，单测通过

[速读](QUICK_READ.md) · [报告 16](速读报告/2026-12-30-16-接回换图与边界修复.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `7d8d3ec`（报告 15）后有未登记的 14 个修改，无未跟踪项目文件。本次接回并提交：`src/core` 的 `copyLayers`、`copyPresets.test`、`preset`、`presetEdit`、`presetLayouts`、`presetReflow`；`src/ui` 的 `PresetCount`、`PresetEditor`、`PresetImage`、`preset.css`；`tests` 的 `preset-child`、`preset-storage`、`preset-edit`、`preset-reflow`。涉及图片背景复制回退、实际父变换、命名、跨页选图、焦点和历史换图。G/C 只读复核，F 独立测试。

## C. 实测结果

主线四套 77/77、全量 61 文件 691/691、类型、Lint、14 文件格式、Rust fmt 和离线 24、Python 15 通过。旧目录 `3f-source-repro` 确有换图来源残留，`3f-source-after`、`3f-pages-16` 有通过标记，不计入全量。未做本版双构建、Edge 全量或 EXE 实跑。

## D. 下一步

处理复核意见。源码稳定后用本机 `node .tools/3f-run.cjs list` 建 `.tools/3f-full-` 清单（如已有 `3f-full-base.txt` 先 `check`，不要重建）。先 `node .tools/3f-run.cjs child 2 preset-child preset-storage`，按剩余文件前台分批，自动逐项核验。再验双构建、更新矩阵与说明。源码未变时不要重跑本次单测和原生测试。

## E. 约束与排雷

不重跑旧 Windows 专项或 3E 清单。3F 全量使用新前缀和新清单。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
