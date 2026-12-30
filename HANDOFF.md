# Pixel Studio 2.0 · 2026-12-30 · 4B 风格配方集成

[速读](QUICK_READ.md) · [报告 44](速读报告/2026-12-30-44-风格配方像素与旧件保护.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §18 第 8 项已验收。接 §8.1、8.2：给两种构图应用相框、撕纸、阴影、背景和装饰，支持调节重叠及大小差异。再重排保留样式。

## B. 已完成改动

`main` 实际接手 `f7ca868` 已含配方、命令、旧件保护和两套单测。原暂存的 `artFrame`、`bounds`、`decorationRender`、`render`、`ArtCollagePanel` TSX/CSS、`art-style.spec` 和 `preset-storage.spec` 八文件随本单提交。无遗漏或未跟踪文件，未推送。

## C. 实测结果

4B 两套单测 34/34、Edge 四项、类型、Lint、20 文件格式通过，含画布、取色、1×/4×、窄窗重开、模拟 IPC 双写。旧 `.tools/4b-*-44` 缺清单，按本轮 [测试](docs/TESTING.md) 为准。尚未完成独立复核、全量及双构建。

## D. 下一步

1. 收 F 几何与 G 存档复核。无需重新接线或复查 4A。4C 复用 `isArtRecipe`、`makeDraft` 和 `applyArtStyle`，命名预设仅保存本机九项规则，重启可复用；坏数据、重名和写入失败不得静默覆盖。
2. [4B/4C](docs/PHASE4_ART.md) 合并做最终全量；代码稳定提交后再用新前缀建 Edge 清单、跑双构建、更新矩阵。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
