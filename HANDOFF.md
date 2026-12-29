# Pixel Studio 2.0 · 2026-12-29 · 2G/2H 续接

[速读](QUICK_READ.md) · [报告 53](速读报告/2026-12-29-53-右键与样式续接.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
2F 已完成。[任务书 §6.3、6.4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)：画布与列表右键同一组命令，支持置顶置底和组内属性编辑，按七类字段复制样式。批处理仅一步历史。

## B. 已完成改动
接手 `main@7552092`，未推送。已核实交接遗漏：`src/core/store.ts`、`src/model.ts`、`src/ui/{Inspector,TextPanel,layerActions,tools}` 已改，另有未跟踪 `src/core/layerContext.ts`。保留并续做，暂未验收。A/B/C/E 分析样式、画布、交互用例和 WebView2。

## C. 实测结果
本轮已核对 Git 差异、七个文件和 §6.3/6.4。2F `922390b` 的 382 单测、Edge 252 和桌面均为历史通过，见 [TESTING](docs/TESTING.md)。无需单独重验 2F。

## D. 下一步
1. 续接 `editGroupMember`、`contextActions`、`canvasContextTargets`。接入两处共用菜单、成员提示与返回。补多选、分段组、锁定、打码子层与输入保护。2H 本地样式快照、按字段合并、一次 `patchMany`，保留几何、裁剪和素材。
2. 两入口共用菜单。主线独占 Edge 和 Git，分别记录专项、全量及 Windows 验收。

## E. 约束与排雷
`Project` 唯一文档，保留列表挂载。旧程序不读 V2，请另存。项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
