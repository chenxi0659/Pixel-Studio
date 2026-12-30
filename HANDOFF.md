# Pixel Studio 2.0 · 2026-12-30 · 3F Edge 168/358

[速读](QUICK_READ.md) · [报告 22](速读报告/2026-12-30-22-自动保存与编辑导出通过.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `7d460bb` 已提交放大采样修复、四路对照和三种换图重开，F/G 复核结束。本机 `.tools/3f-run.cjs` 已按该提交生成 `3f-center-` 清单（47 文件 358 项），核对实际 Edge 通道。

## C. 实测结果

八批 22 文件 168/358，最近 `modes` 23、`art` 25、`tools` 18、`export` 28。`recovery`、`edits` 两个中断批次均已补齐。报告 20 的类型、Lint、691 单测和双构建通过；原生 24、Python 15 见报告 16。主 JS 958.19 kB 有体积提示，EXE 未实跑。

## D. 下一步

先 `node .tools/3f-run.cjs check`。仅按 pending 接 `node .tools/3f-run.cjs imports 2 import-budget ink layer-budget layer-references marker opaque`、`node .tools/3f-run.cjs tree 2 layer-style layer-tree`、`node .tools/3f-run.cjs menu 1 layer-context`。后续分批参照 TESTING 报告 08–09。全过再更新 §7、§18 矩阵及说明。

## E. 约束与排雷

`.tools` 被忽略，glob 空不代表没有证据，用 `Get-ChildItem -Force .tools/3f-center-*`。只认新清单，旧 Windows 专项、3E、`3f-full-`、`3f-final-` 及本版单测和构建勿重跑。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
