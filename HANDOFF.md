# Pixel Studio 2.0 · 2026-12-29 · 2E Edge 207/239

[速读](QUICK_READ.md) · [报告 44](速读报告/2026-12-29-44-打码全量恢复与像素.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
按[任务书 §4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)完成阶段 2E 独立打码层：每笔独立操作，跟随来源图片，旧图迁移与重开像素不变，导出防误露，完成全量和 Windows 验收。

## B. 已完成改动
`main` 从 `794e902` 续接，未推送。`acbfbe0` 核心、清单与容量，`960d8b7` 剪贴板，`9ddaee1` 画布、几何与输出，`312e95b` 界面及 Edge、桌面用例。F/G 结束，反馈均已处理，代码已提交。

## C. 实测结果
单测 376/376、2E Edge 11/11、类型、Lint、前端构建、Rust fmt 和 11 项、Python 模拟 15 项通过。最终 Edge 1–5 片 43+41+45+34+44=207，`.tools/2e-final-` 后缀 `1a/1b/2/3a/3c/3d/4a/4b/5r1/5r2/5p/5new/5old`。其他旧输出及中断项不计。

## D. 下一步
1. 只剩第 6 片 `project` 14、`sampler` 2、`text-placement` 8、`tone-composite` 1、`tooltip` 5、`transform-budget` 2。`pnpm.cmd e2e tests/<文件>.spec.ts … --workers=2 --reporter=dot --output=.tools/2e-final-6<后缀>`，项目文件单跑。源码同 `312e95b` 无需重做前五片或专项。
2. `pnpm.cmd tauri build --no-bundle` 和 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`。后续再做通用树、右键与样式。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
