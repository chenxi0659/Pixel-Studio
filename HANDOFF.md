# Pixel Studio 2.0 · 2026-12-30 · 4A 修后 Edge 266/380

[速读](QUICK_READ.md) · [报告 40](速读报告/2026-12-30-40-编辑导入导出及图层通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

阶段 3（§7、§12.1）已验收。[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8、§18 第 8 项：艺术拼贴允许重叠，重新排列只改位置、尺寸、旋转与层级，保留调色、装饰和非目标内容。

## B. 已完成改动

`main` `9bbc52a` 命令与入口，`a7e31e4` 接回五文件含交互和旧件测试，`8c4afa5` 修复斜放换边。F、G 分工结束。仅文档在途，未推送。

## C. 实测结果

`8c4afa5` 单测 744、类型、Lint、格式、双构建通过，JS 975.09 kB 有提示，EXE 未实跑。`4a-sides-` 九批 266/380，已过重排交互、像素、保存重开、启动、预设、迁移恢复、自动保存、调色标注、导入导出与图层。`recovery`、`imports` 中断已补齐。详见[测试](docs/TESTING.md)。

## D. 下一步

1. `node .tools/4a-run.cjs check` 看 pending。余 114 项，接 `node .tools/4a-run.cjs masks 2 phase2-independent phase2`，再按同一格式 `text 2 phase3-regressions phase3-text`、`pixels 2 picker png-area png-effects png-sized png`、`files 2 privacy project`、`ui 2 sampler text-placement tone-composite tooltip transform-budget`。勿重建清单或重跑已核入批次。
2. 修后清单无遗漏再验收 4A 和更新矩阵；4B 配方、4C 自定义预设独立处理。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
