# Pixel Studio 2.0 · 2026-12-29 · 1F 专项通过，接阶段全量

[速读](QUICK_READ.md) · [报告 06](速读报告/2026-12-29-06-删除回选与剪切保护.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
[方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1。1A–F 交互改动已完成专项，待 Edge 全量及最终版桌面构建与冒烟。

## B. 已完成工作
`main`，1D `ec9ad72`，1E `44ec6fa`，窄栏测试稳定化 `4964901`。本次 1F 与检查点同提交，未推送。`selectionAfterRemoval`、`store.remove` 一次提交回选，`clipboard` 回读事件内引用，`keys` 拦截编辑区 Ctrl+X 连发，`smoke-windows.mjs` 增加画笔、序号、删除和历史断言。

## C. 验证结果
1E 专项 31，1F 专项 5；类型、Lint、前端构建、单测 216、Rust fmt、Rust 11、Python 模拟 15 通过。F/G 交叉验证和 G 重复键修复完成。窄栏首键等启动后双跑 10/10。桌面通过的是增加防连发之前的构建。

## D. 未完成事项与下一步
1. `pnpm.cmd e2e --list` 核清单，`pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/phase1-qa-N` 前台串行，必要时拆文件。旧 193 项清单因新增防连发测试已变化。
2. 单独 `pnpm.cmd tauri build --no-bundle` 后 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`。记录结果。阶段 2 首先处理新增事务预算。

## E. 关键约束与排雷
`Project` 是唯一文档，勿给 Inspector/侧栏/图层列表加 key。项目及草稿含原图，选中导出排除未选遮挡。10,001 层无法保存，先撤销，阶段 2 先补预算。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布、暂存原 PDF、触碰旧工作树或用户剪贴板。Edge 宿主偶发 `4294967295`，用前台分文件跑，自动启动 1420。每次改本单同步速读、检查点、路线、进度与新报告。
