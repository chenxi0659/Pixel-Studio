# Pixel Studio 2.0 · 2026-12-30 · 3F 重排与换图已接回，接数量交互验收

[速读](QUICK_READ.md) · [报告 14](速读报告/2026-12-30-14-接回重排与换图.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `dc85604` 解散，`8c73918` 解散测试。报告 13 之后已有 12 文件，随本单接回：`model`、`core/preset{Reflow,Commands,Edit}`、`canvas/engine`、`ui/Preset{Count,Chooser,Editor,Image}` 和 `preset.css`，以及 `tests/preset-{reflow.test,child.spec}.ts`。不用重新开发。C/G 只读复核，F 独立探针，主线负责集成、Edge 和文档。

## C. 实测结果

本次类型、全量 Lint、十二文件格式通过，重排单测 14/14、`3f-child-14` 换图 Edge 2/2，含窄栏、PNG 与复用后保存重开。解散历史结果见报告 12、13。3F 尚未全量、构建或实跑 EXE。

## D. 下一步

主线在 `tests/preset-child.spec.ts` 复用 `state/addRed/reopen`，补 2→3→2、分离、取消与重做、画布实际层序、候选与数量输入。收齐审查，修复并复验。源码稳定再跑 3F 新 Edge 清单、全量单测、类型、Lint、原生和双构建，更新矩阵及说明。

## E. 约束与排雷

不重跑旧 Windows 专项或 3E 清单。3F 全量使用新前缀和新清单。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
