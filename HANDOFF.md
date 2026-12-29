# Pixel Studio 2.0 · 2026-12-29 · 3E 副本历史已修，画布与窄栏在修

[速读](QUICK_READ.md) · [报告 110](速读报告/2026-12-29-110-副本撤销与窄窗复现.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
3E：创建、预览、应用和编辑。验收父级只能平移和等比、禁入普通组，旧文件不被自动升降版；交互、文件互斥和 V3 授权回归已通过，待独立审查、构建及全量回归后再进入 3F。

## B. 已完成改动
`main` 从 `567222d` 接手（报告 109 后三份测试未提交，已读差异）。`1eaeb64` 撤销重做按图片 ID 找回窗口，已提交 `tests/preset-edit.test.ts`。在途 `tests/preset-child.spec.ts` 增加滚轮落地等待，`tests/preset-interaction.spec.ts` 增长文件名。B 画布，C 预设界面，G 只读状态/存档，F 独立交互探针。主线独占 1420、测试、store、整合与文档。未推送。

## C. 实测结果
本轮 `preset-edit` 19/20 → 与 `preset-history` 合跑 28/28。Edge `.tools/3e-110-repro` 修前 0/3，缩放框 22px、反选双击选底层、滚轮未合并。历史报告 109 单测 653、Rust 24、Python 15。当前版专项、全量和双构建待跑。

## D. 下一步
1. 无需重现报告 110 三例。审阅 B/C 修复和 F/G 结果，跑 `node .tools/3e-view.mjs after` 及两份在途 Edge，检查 920×620、260px、长名与 125.5%。修复重大问题。
2. 定稿后 `node .tools/3e-run.cjs list`，分批 `node .tools/3e-run.cjs <新批名> <并发> <文件名不含扩展名…>`、`node .tools/3e-run.cjs check` 核对。类型、Lint、单测、前端、桌面构建、Edge 全过再验收并更新说明和矩阵。3F 前继续拒绝剪切与删除预设。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档；预览不写项目、历史或草稿，V2/V3 互换只走另存为。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。所有未提交文件须整合前审阅；当日 99 后按数值顺延，不覆盖旧报告。
