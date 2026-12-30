# Pixel Studio 2.0 · 2026-12-30 · 4B/4C 全量 298/389

[速读](QUICK_READ.md) · [报告 49](速读报告/2026-12-30-49-编辑图层与输出回归.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8.1–3：风格应用、保留样式重排和自定义风格离线复用。保护草稿和跨窗口保存。

## B. 已完成改动

`main` 配方与文件 `f7ca868`，相框与面板 `7e115e3`，本机风格 `640af58`，草稿 `d934cf0`，多窗口和键盘 `8a463e9`。开发文件已提交，未推送。无在途分工。

## C. 实测结果

`8a463e9` 808 单测、类型、Lint、格式和双构建通过；桌面 EXE 未实跑。`.tools/4c-library-` 八批 41 文件 298/389。新增 `edits`、`export`、`budget` 和 `layers`。`drafts` 已补齐。详见[测试](docs/TESTING.md)。

## D. 下一步

1. `node .tools/4c-run.cjs check` 只跑 pending。接 `node .tools/4c-run.cjs canvas 3 phase2-independent phase2 phase3-regressions phase3-text`，再跑 `files 3 privacy project sampler text-placement tone-composite tooltip transform-budget`。中断换名拆分，勿重建清单。
2. 完整 Edge 核证后合并验收 [4B/4C](docs/PHASE4_ART.md)，更新矩阵、README 和下一阶段入口。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
