# Pixel Studio 2.0 · 2026-12-30 · 3E 全量 Edge 278/343

[速读](QUICK_READ.md) · [报告 08](速读报告/2026-12-30-08-裁剪蒙版与文字回归.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

3E：创建、预览、应用和编辑。验收父级只能平移和等比、禁入普通组，旧文件不被自动升降版；预设内隐藏打码已有显式恢复入口，V3 重开拦截→恢复→撤销→重做导出像素专项已通过。全量前端、Rust/Python 回归、前端构建和 Tauri 桌面构建已通过，待完整 Edge 清单后再进入 3F。

## B. 已完成改动

`main` `88e7651`，与 `69b7a45` 相比仅文档变更。F 独立核对前十一批通过，G 只读核查 3E 功能范围无阻塞。均已结束。主线补裁剪、蒙版与文字。

## C. 实测结果

修后 `.tools/3e-lock-` 清单 47 文件 343 项，`interactions` 19、`render` 17，七份预设已全过。类型、Lint、格式、Vitest 59 文件 659/659、前端、Rust fmt 和 24、Python 15、Tauri 默认优化构建通过，EXE 未实跑。详见[报告 05](速读报告/2026-12-30-05-背景解锁与预设全套通过.md)。

## D. 下一步

1. `node .tools/3e-run.cjs check` 只接 pending。`3e-lock-` 十三批 35 文件 278/343，`masks` 中断由 `crop` 补齐，`text` 已过。接 `node .tools/3e-run.cjs pixels 2 picker png-area png-effects png-sized png`，随后 `privacy 1 privacy`、`files 1 project`、`ui 2 sampler text-placement tone-composite tooltip transform-budget`。清单不重建，旧 `3e-final-` 不混入。
2. Edge 通过后更新 `docs/TESTING.md`、`docs/UPGRADE_MATRIX.md`、`docs/ROADMAP.md`、`docs/PROGRESS.md`、本交接和速读报告，审阅全部未提交文件后提交但不推送。3F 前继续拒绝剪切与删除预设。

## E. 约束与排雷

不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档；预览不写项目、历史或草稿，V2/V3 互换只走另存为。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。恢复入口只清除 `hidden`，保留锁。禁止操作系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。报告按本机日期顺延，不覆盖旧报告。
