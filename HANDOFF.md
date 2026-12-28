# Pixel Studio 2.0 · 2026-12-28 · 1A 已构建，补全回归

[速读](QUICK_READ.md) · [报告 23](速读报告/2026-12-28-23-键鼠提示与构建.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
首审已完成，进入[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1。首项 1A：指针进入延迟提示、离开即收、快速移动不闪、不挡实际点击，键盘和菜单仍可用。须先复现旧行为，再用 Edge 回归、构建和独立审查验收。

## B. 已完成工作
`main@f9660a7` 已提交 1A。`editor.css` 只让提示及定位层穿透，`index.tsx` 接入 `primitives.tsx::HintProvider`。F/G 实测鼠标等待时 Tab 会被旧提示覆盖，主线增加可取消的 350 ms 计时器、分离已显示与待显示目标。G 复审后补短扫保留焦点提示和 Esc 同按钮内不重开。F 另在 `tests/editor.spec.ts` 准备 1B 回归，尚未提交。

## C. 验证结果
1A 的类型、Lint、单测 200、Edge 提示 5/5、前端和 `pnpm.cmd tauri build --no-bundle` 完整通过；Rust fmt、11 项通过。`.tools/v2-1a-mixed-old`、`v2-1a-focus-old` 有修前失败证据。部分长进程退出 4294967295，不能以进度点计通过。见 [TESTING](docs/TESTING.md)。

## D. 未完成事项与下一步
1. `pnpm.cmd e2e --grep-invert 'editor.spec.ts' --workers=2 --shard=N/5 --reporter=dot --output=.tools/v2-1a-qN` 第 1 片 32 通过，续 2–5；另跑 `pnpm.cmd e2e tests/editor.spec.ts --grep-invert '1B'` 原 5 项。1A 目标共 163。
2. 检查 F 的 1B 旧版结果，再改 Rail、LayerPanel 与 CSS；随后 1C。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。复用已核实的 1420 Vite。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。旧工作树和用户剪贴板不得改动。每次改本单同步双入口、检查点、路线、进度和当日新报告。
