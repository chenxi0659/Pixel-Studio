# Pixel Studio 2.0 · 2026-12-30 · 4A 艺术拼贴重排开工

[速读](QUICK_READ.md) · [报告 35](速读报告/2026-12-30-35-艺术拼贴重排开工.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

阶段 3（§7、§12.1）已验收。[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8、§18 第 8 项：艺术拼贴允许重叠，重新排列只改位置、尺寸、旋转与层级，保留调色、装饰和非目标内容。

## B. 已完成改动

`main` `5b32949` 通过 3G，应用和测试 `d6fa267`，未推送。4A 先按[阶段 4](docs/PHASE4_ART.md)做重排，不改项目格式。主线负责公共类型、几何、事务、接线、Edge 和文档；A/B/C/E 只读分析事务、画布、交互和项目往返。

## C. 实测结果

报告 29 的类型、Lint、694 单测、Rust fmt 和 35、Python 15、双构建与隔离 WebView2 `--recent` 通过。本次 `node .tools/3g-run.cjs check` 及独立 Python 核实 14 批 49 文件 377/377，零漏项、重复、重试；EXE 摘要一致。桌面 V3 双写、强退和安装包待测，详见[测试](docs/TESTING.md)。

## D. 下一步

1. 查 `git status -sb` 核实 4A 文件再接续。`src/model.ts` 定义 `ArtLayoutOptions` 与 `Editor.rearrangeArt`，`src/core/artLayout.ts` 独立计算，两种布局共用装饰边界和等比缩放。
2. 接 `store.ts` 单次提交与 `MultiProperties` 多选入口，验收未选层原位、撤销重做、失败无历史、画布/PNG 与存档往返。尚无 4A 通过记录。配方和自定义预设随后分开验证。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
