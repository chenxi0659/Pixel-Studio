# Pixel Studio 2.0 · 2026-12-30 · 阶段 6 导出

[速读](QUICK_READ.md) · [报告 64](速读报告/2026-12-30-64-三格式入口和快捷键通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[§11](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1143-L1269) 分三步：6A 顶栏三格式与重试，6B 真实预览、选区和记忆，6C 合并和分别导出 PNG。

## B. 已完成改动

`main` `f858fc6` 后随单提交 6A：`navigation.tsx` 顶栏与文件菜单三入口，`ExportDialog` 按本次格式恢复尺寸和质量，Ctrl+E 不变。F 迁移 19 份用例，主线接辅助、三个桌面脚本和专项，G 复核后补强 Esc 清空断言。未推送。6B 的 `regionGesture.ts` 和单测、F 新区域测试、6C 的 `layer_export.rs` 在途，分开收。

## C. 实测结果

6A 修前 0/1，修后 Edge 32+38 全过，补强后另过 1。类型、局部 ESLint/格式与三个脚本语法通过。详见[测试](docs/TESTING.md)，未全量、未跑桌面。阶段 5 已冻结，无需重查。

## D. 下一步

1. 按 §11.3 接 `drawProject` 预览与 B 的八柄计算，隐藏打码先拦预览。`documentEpoch` 隔离，成功才记选区，不改历史。接 F 的 `tests/export-region.spec.ts`。
2. §11.4 接右键、预设子图、E 的逐张安全写入。分批提交、独立复核、全量验收。

## E. 约束与排雷

`Project` 唯一文档；复核打码、透明留边及非等比阴影。保留 `.tools`，代码变化换新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。宿主曾中断，失败目录勿覆盖。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
