# Pixel Studio 2.0 · 2026-12-30 · 3F 键盘复验通过，接极小裁剪

[速读](QUICK_READ.md) · [报告 17](速读报告/2026-12-30-17-重排键盘修复与绘制边界.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `bc6d3bf` 已接回报告 16 全部文件。C 的两个问题用 Edge 复现并修复，`PresetEditor.tsx` 过滤按钮 Enter 连发，`PresetImage.tsx` 在按钮禁用或消失前回焦，`preset-child.spec.ts` 增加连续键盘与同窗口换来源回归。G 事务复核通过，F 发现极端裁剪绘制问题。

## C. 实测结果

`3f-keys-red` 1/3 → `3f-keys-after` 4/4，类型、Lint、三文件格式通过。报告 16 的 691 单测、前端构建为键盘修复前；Rust 24、Python 15 未涉及变动。`3f-full-` 旧基线 354 项，首批中断无 JSON，整份清单废止。尚未全量、桌面构建或实跑 EXE。

## D. 下一步

主线已复现 `.tools/3f-f16/draw.mjs` 及 `float`，见 TESTING。先给 `tests/preset-render.spec.ts` 加真实取色和 1×/4× PNG 对照，处理 `src/render.ts` 局部绘制参数溢出；复验探针与全量单测、类型、Lint、双构建。冻结源码后修改本机 `.tools/3f-run.cjs` 前缀为 `3f-final-`，用 `list`、分批、`check` 核对所有 ID。更新矩阵和说明。

## E. 约束与排雷

不重跑旧 Windows 专项或 3E 清单。3F 全量使用新前缀和新清单。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
