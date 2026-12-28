# Pixel Studio 2.0 · 2026-12-28 · 1D 文字落点开工

[速读](QUICK_READ.md) · [报告 27](速读报告/2026-12-28-27-文字落点接手.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1D。只在画布有效单击后创建文字，自动聚焦，平移和取消无副作用，创建与输入各一步。

## B. 已完成工作
接手 `main@f9d1114`，已核实下方 1C 结果对应的提交与源代码。`core/keys.ts` 和 `ui/navigation.tsx` 仍直接调 `store.addText()` 按视口中心创建；`EditorShell` 折叠时卸载 Inspector。已安排 F 先写独立回归，B/C/E 分析画布、面板和原生联动。
1A `f9660a7`、1B `c5c12d5`、1C `ce120af` 已验收，均未推送。1C 将严格联合类型 `ImageTab` 和当前图片 ID 状态提升到 `EditorShell`，`Inspector`/`LayerProperties` 改为受控标签；临时工具与折叠只卸载视图，不卸载标签状态。选中图片变化回到“变换”，项目替换因清空选择而重置；没有把标签写入 `Project`、自动保存或撤销历史。补充 `tests/project.spec.ts` 的临时工具、折叠、换图、同 ID 重开、不同项目、撤销/重做和未选中行拖排回归；冒烟脚本在进入裁剪前显式选择“变换”。

## C. 验证结果
本轮仅核对 Git、代码与 1420 Vite。下方为历史基线，1D 尚未验收。
1C 定向 `project.spec.ts` 14/14；Edge 全量按文件串行拆分 176/176（四片原并行运行会出现已知宿主退出码 `4294967295`，串行拆分全部通过）。类型检查、Lint、Vitest 200/200、前端构建、Rust fmt、Rust 11/11、Tauri `--no-bundle` 和 `smoke-windows.mjs` 均通过。Vite 仍有主包超过 500 kB 的提示。完整记录见 [TESTING](docs/TESTING.md) 与[报告 26](速读报告/2026-12-28-26-临时工具标签验收.md)。

## D. 未完成事项与下一步
1. 看 `tests/text-placement.spec.ts` 与旧版失败证据。按 `Tool='text'`、`addText(point: UV)` 合同接入核心、画布与 UI；迁移现有按 T/按钮直接建字的测试。
2. 复验 1D、更新记录并提交，接 1E 和 1F。无需重跑 1C 基线。不要给整个 `Inspector`、侧栏或 `LayerPanel` 增加 key。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。复用已核实的 1420 Vite。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。测试宿主偶发 `4294967295`，须以前台串行完整结果为准。旧工作树和用户剪贴板不得改动；根目录原 PDF 保持未跟踪。每次改本单同步双入口、检查点、路线、进度和当日新报告。
