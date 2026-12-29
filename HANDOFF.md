# Pixel Studio 2.0 · 2026-12-29 · 2G/2H 修复后全量 63/284

[速读](QUICK_READ.md) · [报告 58](速读报告/2026-12-29-58-七项修复与图层回归.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
2F 已完成。[任务书 §6.3、6.4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)：画布与列表右键同一组命令，支持置顶置底和组内属性编辑，按七类字段复制样式。批处理仅一步历史。

## B. 已完成改动
`main@ca4918c` 已含失败回归。本次提交顶栏与右键释放保护、列表交叠取消、Esc 框选、捕获阶段结束拖动、输入先提交、裁剪与内移按指针隔离。F/C 和 G/B 已结束。说明、架构、决策和矩阵已更新。未推送。

## C. 实测结果
修后新增 7/7，类型、Lint、格式、单测 399、前端构建通过，Rust fmt、11 项和 Python 模拟 15 项及脚本语法已验。全量 39 文件 284 项，完整结果 `.tools/2gh-final-` 后缀 `4a`、`3ctx`、`3style` 共 63 项，覆盖 `phase2-independent`、`phase2`、`layer-context`、`layer-style`、`layer-tree`。桌面仍为 2F。

## D. 下一步
1. 排除上述五文件，按 `pnpm.cmd e2e --list` 从 `adjustments` 起分批跑余下 34 文件 221 项，沿用 TESTING 的目录前缀。中断的 `3menu` 已拆跑，无需再跑。
2. `pnpm.cmd tauri build --no-bundle` 和 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`，核实 WebView2 里三层的样式、撤销、草稿和 4K 像素，更新 README 桌面版本。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
