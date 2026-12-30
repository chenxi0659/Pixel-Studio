# Pixel Studio 2.0 · 2026-12-30 · 3F 像素回归与双构建通过

[速读](QUICK_READ.md) · [报告 18](速读报告/2026-12-30-18-极小裁剪像素与双构建.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `bc6d3bf` 接回上轮，`2dc0ef4` 键盘修复。本次 `src/render.ts` 先合成蒙版缩放与裁剪尺寸，`tests/preset-render.spec.ts` 覆盖 JS 及 Canvas 两种范围溢出。G 事务、C 交互及 F 绘制复核均结束，无在途分工。

## C. 实测结果

极值取色和 PNG 0/1 → 1/1。类型、Lint、两文件格式、691 单测、前端和桌面构建通过；Rust 24、Python 15 见报告 16，对照未变。主 JS 958.16 kB 有体积提示，EXE 未实跑。`3f-full-` 旧清单已废止。

## D. 下一步

只剩本版 Edge 全量、验收矩阵与说明。`.tools/3f-run.cjs` 已指向 `3f-final-`，若存在 `3f-final-base.txt` 先 `node .tools/3f-run.cjs check`，否则 `node .tools/3f-run.cjs list`。从 `node .tools/3f-run.cjs child 2 preset-child preset-storage` 开始，按 pending 继续。中断无 JSON 才换批名。未变更源码无需复跑单测和构建。

## E. 约束与排雷

不重跑旧 Windows 专项或 3E 清单。3F 全量使用新前缀和新清单。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
