# Pixel Studio 2.0 · 2026-12-30 · 4A 重排已接入多选

[速读](QUICK_READ.md) · [报告 36](速读报告/2026-12-30-36-接回重排与多选入口.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

阶段 3（§7、§12.1）已验收。[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8、§18 第 8 项：艺术拼贴允许重叠，重新排列只改位置、尺寸、旋转与层级，保留调色、装饰和非目标内容。

## B. 已完成改动

`main` `8242b95` 后接回 `src/model.ts`、`src/core/{store,artLayout,artLayout.test}.ts`、`src/ui/ArtCollagePanel.tsx`、`tests/art-rearrange.test.ts`。`src/ui/tools.tsx` 接入多选，输入不合法时禁用操作。七文件随本次记录提交，未推送。规则见[阶段 4](docs/PHASE4_ART.md)。

## C. 实测结果

4A 两套 Vitest 41/41、类型与七文件 ESLint 通过。含 100 图、实际 4 MiB 限额、撤销重做及 V3 往返。旧版 3G 377/377 等见[测试](docs/TESTING.md)，勿累计。

## D. 下一步

1. 接续 `tests/art-rearrange.spec.ts` 的真实按钮、窄窗键盘、画布与 PNG 像素、保存重开；E 单独补 `tests/art-compat.test.ts`，F 边界探针和 G 独立审查待收。勿重写已有布局和面板。
2. 整合后全量单测、类型、Lint、双构建及新基线 Edge。4A 尚未验收；4B 配方和 4C 自定义预设分开验证。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
