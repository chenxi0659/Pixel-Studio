# Pixel Studio 2.0 · 2026-12-29 · 阶段 1 已验收，接 2A

[速读](QUICK_READ.md) · [报告 09](速读报告/2026-12-29-09-桌面验收与新增超限复现.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
按[方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §14 进入阶段 2。2A 先保护新增图层：临界值可保存，整批超限时提示并保留选择、工具、会话、历史、保存点与草稿。

## B. 已完成改动
`main`，1D `ec9ad72`、1E `44ec6fa`、1F `4202fac`；Edge 记录 `649c8a1`、`a05813e`。阶段 1 已验收。未推送，原 PDF 未跟踪。2A 仅 F 的 `tests/layer-budget.test.ts` 在途。

## C. 实测结果
`4202fac` Edge 194/194、最终 Tauri `--no-bundle` 和 WebView2 冒烟通过；既有类型、Lint、单测 216、Rust fmt、Rust 11、Python 模拟 15 通过。2A 新测在旧代码 0/16，A 独立复现六入口无需再复现。见 [TESTING](docs/TESTING.md)。

## D. 下一步
1. `core/store.ts` 统一追加并在 `settleEdit()` 前用 `prepareManifest(captureProject(candidate))` 校验，`add` 返回布尔，失败无文字焦点、粘贴回选和部分导入。原图测试夹具需适配。主线接 `main` 提示和回收，保留 ZIP 去重与原生读取限制。
2. 跑 `pnpm.cmd test tests/layer-budget.test.ts`、合成粘贴、Edge 实际提示及全套回归。另排已有层编辑超限，尤其重命名、长文字、打码。

## E. 约束与排雷
`Project` 是唯一文档，保留图层列表挂载和 V1。项目和草稿含原图，选中导出排除未选遮挡。暂勿突破 10,000 层，超出先撤销。Edge 前台串行，退出 `4294967295` 时按文件拆开。勿推送、发布、改旧工作树、暂存原 PDF、触碰用户剪贴板或主动压缩、切换模型。改本单同步速读、报告、检查点、路线、进度。
