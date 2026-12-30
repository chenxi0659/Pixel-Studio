# Pixel Studio 2.0 · 2026-12-30 · 3F 解散已验证，接数量重排

[速读](QUICK_READ.md) · [报告 13](速读报告/2026-12-30-13-解散容量与事务验证.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

接任务书 §7.8–7.9。先让解除或删除父层保留所有子图、移除背景、一步撤回、保存重开，锁或预算拒绝时不改变历史。后做数量、分离、替换、交换和复用。

## B. 已完成改动

`main` `dc85604` 实现 `store.remove` 和「解除预设」，支持混选、父位保图和背景锁保护；含预设剪切拒绝。F 的 `tests/preset-dissolve.test.ts` 随本单入库。下一批在途：主线 `model.ts` 约定 `beginPresetReflow`、`changePresetPicture`，C 数量 UI，F 重排测试。

## C. 实测结果

解散事务先红后绿，F 11/11，主线追加未选父目标后 12/12，含真实清单超限拒绝。类型复验通过（新增重排合同前）。另三套 52/52、Edge 3/3；两个文件合跑宿主退出不计，阶段全量统一覆盖。未构建、未全量。

## D. 下一步

主线写 `presetReflow.ts`、`presetCommands.ts`，按原背景框布局，`presetEdit.reflow` 复用创建预览保护，同父进出预览也要在 `canvas/engine.ts` 重建层栈。预览取消回原编辑，应用一步。替换、交换和复用入口归主线 `PresetImage.tsx`；C 负责 `PresetChooser`、`PresetEditor`、`PresetCount` 和 `preset.css`；F 仅 `tests/preset-reflow.test.ts`。

## E. 约束与排雷

不重跑旧 Windows 专项或 3E 清单。3F 全量使用新前缀和新清单。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
