# Pixel Studio 2.0 · 2026-12-30 · 4A 重排接回与整合

[速读](QUICK_READ.md) · [报告 37](速读报告/2026-12-30-37-接回重排边界与旧项目验证.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

阶段 3（§7、§12.1）已验收。[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8、§18 第 8 项：艺术拼贴允许重叠，重新排列只改位置、尺寸、旋转与层级，保留调色、装饰和非目标内容。

## B. 已完成改动

`main` `9bbc52a` 已有命令和入口。本次接回 `src/core/artLayout{,.test}.ts`、`tests/art-rearrange.test.ts`、`tests/art-compat.test.ts` 和 `tests/art-rearrange.spec.ts`，随记录提交，未推送。主图中心留空、粗描边保护、重放精度与旧件测试已写；交互脚本已完整，勿重写。见[阶段 4](docs/PHASE4_ART.md)。

## C. 实测结果

4A 三套 49/49（含 V1、V2、V3），全量单测 743/743、类型、Lint、九文件格式及前端构建通过。JS 975.04 kB 有提示。现场旧 Edge 仅有 `.last-run.json`，不计入本轮。

## D. 下一步

1. 收 F 数值与 G 独立复核。先查 `.tools/4a-board-base.txt`，无基线才 `node .tools/4a-run.cjs list`，否则 `node .tools/4a-run.cjs check`；接 `node .tools/4a-run.cjs art 2 art-rearrange startup`（以 pending 文件名为准）。剩余分批，勿重复已计入文件。
2. `pnpm.cmd tauri build --no-bundle -- -j 3`，核输出。清单无遗漏、复核通过再验收 4A 和更新矩阵；4B 配方、4C 自定义预设独立处理。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
