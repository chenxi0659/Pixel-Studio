# Pixel Studio 2.0 · 2026-12-29 · 3E 父级事务已核实，编辑接线中

[速读](QUICK_READ.md) · [报告 105](速读报告/2026-12-29-105-接回父级与未提交接口.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
3E：创建、预览、应用和编辑。先验证父级只能平移和等比、禁入普通组，旧文件不被自动升降版。

## B. 已完成改动
接手实际为 `main` `b1e3a47`：父级白名单、重投影、禁组与属性已提交。另接回 `tests/preset-parent.test.ts`、`src/model.ts`、`src/main.tsx`、`src/project/{writePolicy.ts,useRecovery.tsx}`、`src/ui/AutosaveDialog.tsx` 六份在途文件，保留并续做。

## C. 实测结果
本轮 `pnpm.cmd test tests/preset-parent.test.ts` 19/19，类型检查仅缺 store 的 11 个预设成员。历史 `7b311bb` Edge 324/324 与双构建已通过，EXE 未实跑。

## D. 下一步
1. 按现有 `model.ts` 实现临时父层、应用与编辑事务、互斥；B 画布，C 右栏与列表，F 事务测试，E 存档测试。不要重复写父级或推翻已接回接口。
2. 交互就绪后开放 V3 文件与草稿，验证手势、旧件权限与全量。3F 前保持拒绝剪切与删除。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。当日 99 后按数值顺延，不覆盖旧报告。
