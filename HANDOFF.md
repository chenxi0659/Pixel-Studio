# Pixel Studio 2.0 · 2026-12-30 · 3E 背景锁已修，Edge 36/343

[速读](QUICK_READ.md) · [报告 05](速读报告/2026-12-30-05-背景解锁与预设全套通过.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

3E：创建、预览、应用和编辑。验收父级只能平移和等比、禁入普通组，旧文件不被自动升降版；预设内隐藏打码已有显式恢复入口，V3 重开拦截→恢复→撤销→重做导出像素专项已通过。全量前端、Rust/Python 回归、前端构建和 Tauri 桌面构建已通过，待完整 Edge 清单后再进入 3F。

## B. 已完成改动

`main` `e5d5613` 接回恢复入口与三份测试。之后主线修 `presetEdit.ts`、`model.ts`、`PresetEditor.tsx` 和 `preset-storage.spec.ts`，F 补 `preset-edit.test.ts`，G 已独立复验。图片背景和打码分步解锁，不动原图、窗口或显隐。未推送。

## C. 实测结果

修后 `.tools/3e-lock-` 清单 47 文件 343 项，`interactions` 19、`render` 17，七份预设已全过。类型、Lint、格式、Vitest 59 文件 659/659、前端、Rust fmt 和 24、Python 15、Tauri 默认优化构建通过，EXE 未实跑。详见[报告 05](速读报告/2026-12-30-05-背景解锁与预设全套通过.md)。

## D. 下一步

1. 先 `node .tools/3e-run.cjs check`，只跑 pending。清单与辅助脚本已切换为 `3e-lock-`。`presets` 和 `migrate` 宿主中断，无 JSON 不计。用 `node .tools/3e-run.cjs restore 2 migration phase4-recovery`、`node .tools/3e-run.cjs modes 1 autosave-modes` 续跑，随后按新批次名分批核对。不要混入修前 `3e-final-` 60 项。
2. Edge 通过后更新 `docs/TESTING.md`、`docs/UPGRADE_MATRIX.md`、`docs/ROADMAP.md`、`docs/PROGRESS.md`、本交接和速读报告，审阅全部未提交文件后提交但不推送。3F 前继续拒绝剪切与删除预设。

## E. 约束与排雷

不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档；预览不写项目、历史或草稿，V2/V3 互换只走另存为。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。恢复入口只清除 `hidden`，保留锁。禁止操作系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。报告按本机日期顺延，不覆盖旧报告。
