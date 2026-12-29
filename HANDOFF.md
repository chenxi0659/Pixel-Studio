# Pixel Studio 2.0 · 2026-12-29 · 3D 独立复核通过，Edge 17/324

[速读](QUICK_READ.md) · [报告 100](速读报告/2026-12-29-100-远坐标和背景边界.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
3D：共用预览、取色与导出，验证三种背景、窗口裁切、整体变换、隐藏打码拦截和放大 PNG。编辑器入口留到 3E。

## B. 已完成改动
`main` `2f7270c` 接缝，`0b05bef` 图片背景尺寸校验和 F 单测，`7b311bb` 双精度投影、Fabric 和输出实测。F/G 均复验通过。业务和测试已入库，未推送。

## C. 实测结果
`7b311bb` 类型、全量 Lint、15 文件格式、600 单测、Rust fmt 和 24、Python 15、前端构建通过。Edge `.tools/3d-7b311bb-list.json` 45 文件 324 项，`presets` 五文件 17/17。见[实测](docs/TESTING.md)。

## D. 下一步
1. 运行 `node .tools/3d-check.cjs` 只补 pending。`node .tools/3d-batch.cjs recovery 2 autosave-modes phase4-recovery` 等，另含 migration。每批独立名称，已过的预设五份不重跑。
2. `pnpm.cmd tauri build --no-bundle -- -j 3`、记录 EXE 哈希。324/324 后进入 3E，编辑器仍拒绝 V3，接入前锁住父级旋转、非等比与组内变换。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。当日 99 后按数值顺延，不覆盖旧报告。
