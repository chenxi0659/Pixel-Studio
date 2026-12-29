# Pixel Studio 2.0 · 2026-12-29 · 2F 补测通过，回归 43/249

[速读](QUICK_READ.md) · [报告 49](速读报告/2026-12-29-49-折叠窄栏与文字.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
按[任务书 §6.1](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)推进 2F：组合和图片的子层可展开折叠，保留原始层序、选择、拖排、锁定、警告和历史。折叠无文档副作用。

## B. 已完成改动
`main` 实际应用 `0430c38`，未推送。组合按原层序分段，各段共用折叠和统计；新选中子层展开对应祖先。接手时 `tests/layer-tree.spec.ts`、`tests/phase3-regressions.spec.ts`、`scripts/smoke-windows.mjs` 已有补测，已核对差异，勿重写。

## C. 实测结果
报告 48 的类型、Lint、382 单测和 Edge 8 项为既有记录。本次 `.tools/2f-extra` 3/3，脚本语法通过。Edge 完整清单 37 文件 249 项，首批 `.tools/2f-final-1a`、`1b` 25+18 通过。独立复核中。

## D. 下一步
1. 接 `editor` 起的剩余 29 文件，按文件分批，见 [TESTING](docs/TESTING.md)。收 F/G、类型、Lint、构建与桌面实跑。主线独占 Edge 和 Git。
2. 接 §6.3 画布和列表右键、置顶置底与组内编辑，然后 §6.4 选择性复制样式。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
