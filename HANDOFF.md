# Pixel Studio 2.0 · 2026-12-30 · 3F 拆分与换图重开通过

[速读](QUICK_READ.md) · [报告 20](速读报告/2026-12-30-20-拆分像素一致与三种换图重开.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

完成 §7.8–7.9。增减与分离必须先选布局、可取消、一次应用，原图保留；替换、交换、复用可撤销且能重开。验收后再接 3G。

## B. 已完成改动

`main` `e4a8bf7` 后修复 `src/render.ts` 放大采样，`preset.spec.ts` 逐像素比对四条路径，`preset-child.spec.ts` 分别核验三种换图存档。F/G 两名只读复核结束，已补交换撤销后复用、回选和写入说明。本机 `.tools/3f-run.cjs` 切到 `3f-center-`，明确核对实际 Edge 通道。

## C. 实测结果

四路像素严格一致，拆分与极值等 8/8，重开 3/3，追加撤销分支 1/1。类型、Lint、三文件格式、691 单测、双构建通过。原生 24、Python 15 沿用报告 16。主 JS 958.19 kB 有体积提示，EXE 未实跑。本版全量 Edge 待跑。

## D. 下一步

先 `node .tools/3f-run.cjs check`。仅当 `Test-Path .tools/3f-center-base.txt` 为假才 `node .tools/3f-run.cjs list`。按 pending 跑 `node .tools/3f-run.cjs child 2 preset-child preset-storage`、`node .tools/3f-run.cjs render 3 preset-canvas preset-interaction preset-render preset-thumbnails preset`；其余分批参照 TESTING 报告 06–09。全过再更新 §7、§18 矩阵及说明。

## E. 约束与排雷

`.tools` 被忽略，glob 空不代表没有证据，用 `Get-ChildItem -Force .tools/3f-center-*`。只认新清单，旧 Windows 专项、3E、`3f-full-`、`3f-final-` 及本版单测和构建勿重跑。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
