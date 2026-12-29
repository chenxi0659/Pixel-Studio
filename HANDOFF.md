# Pixel Studio 2.0 · 2026-12-29 · 2G/2H 专项通过

[速读](QUICK_READ.md) · [报告 54](速读报告/2026-12-29-54-右键与样式专项.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
2F 已完成。[任务书 §6.3、6.4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)：画布与列表右键同一组命令，支持置顶置底和组内属性编辑，按七类字段复制样式。批处理仅一步历史。

## B. 已完成改动
`main@3274b8e` 实际已有 14 改 9 新。两入口通过 `canvas/contextMenu`、`ui/LayerMenu`、`layerActions` 和 `editGroupMember` 接通；`core/layerStyle`、`ui/StylePicker`、专项测试和桌面脚本也已落盘。随本次检查点提交，未推送。勿重新实现。

## C. 实测结果
类型、Lint、脚本语法通过，三文件单测 32/32、Edge `layer-context` 与 `layer-style` 18/18，见 [TESTING](docs/TESTING.md)。2F `922390b` 仍为上次已验收桌面版。

## D. 下一步
1. F 独立验核心边界，G 审交互；收齐结论、补回归并修复。桌面脚本只查了语法，尚未跑新 EXE。
2. 修后按 `pnpm.cmd e2e --list` 逐批全量，跑单测、构建、原生和隔离 WebView2，记录各批结果并更新使用说明。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
