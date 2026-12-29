# Pixel Studio 2.0 · 2026-12-29 · 2E Windows 构建完成，接桌面像素

[速读](QUICK_READ.md) · [报告 46](速读报告/2026-12-29-46-打码桌面构建.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
按[任务书 §4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)完成阶段 2E 独立打码层：每笔独立操作，跟随来源图片，旧图迁移与重开像素不变，导出防误露，完成全量和 Windows 验收。

## B. 已完成改动
`main@32634f0` 续接，未推送。应用同 `312e95b`。工作区 `scripts/smoke-windows.mjs` 已加 4K PNG 解码和隐藏时请求计数，待实跑。A/E 与 B/C 两名只读助手并行分析下一项 §6.1。

## C. 实测结果
单测 376/376、2E Edge 专项 11/11、类型、Lint、前端构建、Rust fmt 和 11 项、Python 模拟 15 项通过。最终 Edge 36 文件 239/239，16 份完整输出已核对，目录见检查点。

## D. 下一步
`pnpm.cmd tauri build --no-bundle`、`node --check scripts/smoke-windows.mjs` 通过。无需重复构建或浏览器回归。

1. `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`。检查绘制、移动、隐藏时拦截和撤销后的 PNG 像素。
2. 同步桌面验收结果。后续再做通用树、右键与样式。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
