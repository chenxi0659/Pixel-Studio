# Pixel Studio 2.0 · 2026-12-30 · 3F 拆分像素差异已复现

[速读](QUICK_READ.md) · [报告 19](速读报告/2026-12-30-19-接回清单与拆分像素差异.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `ae6ee36`，接手时干净。已接回 `.tools/3f-final-` 清单和两批证据。F 只读独立核证，G 只读核对 §7 与验收范围。主线负责绘制、Edge、交接与 Git。

## C. 实测结果

`check` 计入 `child` 25/357；`render` 24/25 整批排除。单跑 `preset.spec.ts:187` 再现 1 个像素变化，预期 0。报告 18 的 691 单测、类型、Lint、双构建和极值取色通过，EXE 未实跑，主 JS 有体积提示。

## D. 下一步

先定位 `src/render.ts` 缩放、裁剪与 `detachPresetImage` 的采样差异，保留严格像素断言。联跑 `preset.spec.ts` 和 `preset-render.spec.ts`，修后前端、桌面构建及单测，提交修复后换新前缀全量 Edge，再更新 §7 矩阵与说明。勿重跑修前失败。

## E. 约束与排雷

`.tools` 被忽略，glob 空不代表没有证据，先用 `Get-ChildItem -Force .tools/3f-final-*`。不重跑旧 Windows 专项、3E 或 `3f-full-`。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
