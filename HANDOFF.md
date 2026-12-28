# Pixel Studio 2.0 · 2026-12-28 · 首审完成

[速读](QUICK_READ.md) · [报告 21](速读报告/2026-12-28-21-需求审查.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
首审已完成，进入[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1。首项 1A：指针进入延迟提示、离开即收、快速移动不闪、不挡实际点击，键盘和菜单仍可用。须先复现旧行为，再用 Edge 回归、构建和独立审查验收。

## B. 已完成工作
`main` 接手 `02b43fc`，`81f969b` 原样纳入任务书、补 `QUICK_READ.md`。四名子智能体核对核心、画布、UI、原生；主线复核并建立 `docs/UPGRADE_MATRIX.md`、`docs/PHASE1.md`，更正 `docs/DECISIONS.md` 隐藏层行为。`store.commit/step`、`mountWorkspace`、`drawLayer`、项目和三格式输出均保留。当前仍是应用 `51fec7b`，不重复旧 Phase 4 开发。

## C. 验证结果
`pnpm.cmd typecheck`、`lint`、`test`（200）、`e2e`（分五片 158）、`build`、`tauri build --no-bundle`、Rust fmt/test（11）、Python 脚本回归（15）通过。最初若干进程退出 4294967295，已逐片完整复跑。命令、证据和历史结果见 [TESTING](docs/TESTING.md)。

## D. 未完成事项与下一步
1. 在 `tests/tooltip.spec.ts` 覆盖「平移」提示挡住「选择」；`src/ui/index.tsx` 与 `editor.css` 仅改 Tooltip 行为，避免影响菜单的定位层。
2. 独立审查与全量验收，记录 1A。其后 1B 精简左栏和图层按钮，1C 保持图片属性标签。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。复用已核实的 1420 Vite。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。旧工作树和用户剪贴板不得改动。每次改本单同步双入口、检查点、路线、进度和当日新报告。
