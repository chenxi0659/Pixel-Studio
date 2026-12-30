# Pixel Studio 2.0 · 2026-12-30 · 4C 自定义风格与草稿风险

[速读](QUICK_READ.md) · [报告 45](速读报告/2026-12-30-45-自定义风格重启与草稿风险.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8.1–3：风格应用、保留样式重排和自定义风格离线复用。进入验收前先处理连续操作的草稿期限。

## B. 已完成改动

`main` 配方与文件 `f7ca868`，相框与面板 `7e115e3`。随本单提交 `src/ui/artPresets.ts`、`ArtPresetDialog.tsx`、`ArtCollagePanel` TSX/CSS、`tests/art-presets` 两套。仅保存名称和九项参数；打开时读本机，写前核原值，失败保留旧记录。未推送。

## C. 实测结果

4B 定向 34+4，4C 单测 22、Edge 3（含隔离配置两次启动）、类型、局部 Lint 与格式通过。F 几何通过，保守外框和非等比阴影限制见[测试](docs/TESTING.md)。G 发现连续改变写入资格会推迟草稿。4C 复核、全量及双构建待做。

## D. 下一步

1. `src/project/autosave.test.ts` 补连续 10 秒每秒切换目标资格；`autosave.ts::update` 在取消无效目标的同时保留待写批次截止时间。确认第 10 秒写最新草稿，旧件不写，恢复资格可双写。收 4C 复核。
2. 代码稳定提交后再用新前缀建 Edge 清单，合并验收 [4B/4C](docs/PHASE4_ART.md)、双构建、更新矩阵。无需重复 4A 或接线。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
