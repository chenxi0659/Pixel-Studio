# Pixel Studio 2.0 · 2026-12-30 · 4A 修复斜放换边

[速读](QUICK_READ.md) · [报告 38](速读报告/2026-12-30-38-斜放换边修复与独立复验.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

阶段 3（§7、§12.1）已验收。[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8、§18 第 8 项：艺术拼贴允许重叠，重新排列只改位置、尺寸、旋转与层级，保留调色、装饰和非目标内容。

## B. 已完成改动

`main` `9bbc52a` 命令与入口，`a7e31e4` 接回五文件含交互和旧件测试。这次 `src/core/artLayout{,.test}.ts` 限定最后比较候选侧边时的舍入容差，随记录提交，未推送。F、G 分工结束。

## C. 实测结果

修前 `4a-board-` 73/380（重排、启动、预设）和桌面构建通过，冻结。修后 F 87,917 个位置，77 个误判清零。重排 50 项、全量 744 项、类型、Lint、两文件格式、前端构建通过，JS 975.09 kB 有提示。详见[测试](docs/TESTING.md)。

## D. 下一步

1. 单独 `pnpm.cmd tauri build --no-bundle -- -j 2`。`.tools/4a-run.cjs` 已切换 `4a-sides-`。仅无 `4a-sides-base.txt` 时 `node .tools/4a-run.cjs list`，否则 `node .tools/4a-run.cjs check`。先 `node .tools/4a-run.cjs entry 2 art-rearrange startup startup-create`；按 pending 分批，独占 Edge。
2. 修后清单无遗漏再验收 4A 和更新矩阵；4B 配方、4C 自定义预设独立处理。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
