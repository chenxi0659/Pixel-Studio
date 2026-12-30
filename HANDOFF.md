# Pixel Studio 2.0 · 2026-12-30 · 草稿期限已修，接 4C 复核

[速读](QUICK_READ.md) · [报告 46](速读报告/2026-12-30-46-草稿期限修复与跨项目粘贴.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8.1–3：风格应用、保留样式重排和自定义风格离线复用。保护草稿和跨窗口保存。

## B. 已完成改动

`main` 配方与文件 `f7ca868`，相框与面板 `7e115e3`，本机风格 `640af58`。随本单提交 `autosave` 及测试、`writePolicy`、`art-storage`、`preset-write` 和 `preset-dissolve`。取消旧目标时保留同批草稿期限，手动写入必传艺术装饰标识。未推送。

## C. 实测结果

草稿第 10 秒修前 0 次 → 修后 1 次；68 项专项、802 项单测、类型、Lint、格式和前端构建通过。4B/C 专项见[测试](docs/TESTING.md)。G 发现两个窗口同时保存可能覆盖、名称可能看不清、确认返回丢焦点。最终全量 Edge 及桌面待做。

## D. 下一步

1. `ui/artPresets` 在 Web Lock 内比较并写入；`ArtPresetDialog` 处理不可见名称和确认返回焦点。补双窗口与键盘回归，收 G 复验。
2. 代码稳定提交后 `node .tools/4c-run.cjs list`（已准备，前缀 `4c-library-`，尚未建清单），合并验收 [4B/4C](docs/PHASE4_ART.md)、双构建、更新矩阵。无需重复 4A 或接线。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
