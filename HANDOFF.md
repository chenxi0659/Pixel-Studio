# Pixel Studio 2.0 · 2026-12-29 · 3D 固定背景和选中输出

[速读](QUICK_READ.md) · [报告 98](速读报告/2026-12-29-98-固定背景与输出保护.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
3D：共用预览、取色与导出，验证三种背景、窗口裁切、整体变换、隐藏打码拦截和放大 PNG。编辑器入口留到 3E。

## B. 已完成改动
`main` `7e8ecd7` 结束 3C；`65da91f` 主线合成和 Fabric、D 输出边界及保护，未推送。F 的 `tests/preset-render.spec.ts` 已写未提交，G 独立复核在途。

## C. 实测结果
3D 类型、十文件格式、局部 ESLint、几何布局 54 和导出 15 通过，Edge `.tools/3d-canvas-recovery` 2/2（DPR 1.5 下窗口离屏、背景和异常恢复）。3C 317/317 仅为旧基线。见[实测](docs/TESTING.md)。

## D. 下一步
1. F 和主线 Edge 3/4，在 (46,10) 复现小数接缝 Alpha 165；单独探针去掉图片矩形裁切为 255。修复内外双重裁切，跑 `tests/preset-render.spec.ts`，接 G 反馈。保留 V3 编辑器门禁。
2. 按最终版另建 `.tools/3d-` 清单和结果目录，逐项核对 Edge，再做双构建和全量验收。3C 及以前无需重验。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
