# Pixel Studio 2.0 · 2026-12-29 · 2F 修后 210/252

[速读](QUICK_READ.md) · [报告 51](速读报告/2026-12-29-51-折叠历史与像素回归.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
按[任务书 §6.1](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)推进 2F：组合和图片的子层可展开折叠，保留原始层序、选择、拖排、锁定、警告和历史。折叠无文档副作用。

## B. 已完成改动
`main` `0430c38` 与补测 `bfca354`，未推送。F/G 两份复核已收齐。修复展开组标题拖排、分段 Ctrl 选择、单文字组意外展开，补可见区跟随和三项测试。

## C. 实测结果
修复 `922390b`，类型、Lint、Edge 专项 2+1，`.tools/2f-qa-` 后缀 `1/2a/2b/3tree/3b/3c/4a/4b/5a/5b` 完整通过 210 项。脚本语法已过。

## D. 下一步
1. 只剩 Edge `privacy`、`project`、`sampler`、`text-placement`、`tone-composite`、`tooltip`、`transform-budget`，再跑单测、前端与桌面。主线独占 Edge 和 Git。
2. 接 §6.3 画布和列表右键、置顶置底与组内编辑，然后 §6.4 选择性复制样式。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
