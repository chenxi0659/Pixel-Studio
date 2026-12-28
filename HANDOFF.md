# Pixel Studio 2.0 · 2026-12-28 · 1D 核心通过，待画布联调

[速读](QUICK_READ.md) · [报告 28](速读报告/2026-12-28-28-文字落点核心.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1D。只在画布有效单击后创建文字，自动聚焦，平移和取消无副作用，创建与输入各一步。

## B. 已完成工作
`main@453496e` 上的未提交改动：`model.Tool` 已加 `text`，`store.addText(point)` 限于文字模式和有限坐标；`keys` 保留原选择，Esc/V 可退出。六个旧测试文件已迁移，F 新增 `tests/text-placement.spec.ts`。B 独占 `src/canvas`、C 独占 `src/ui`，待整合。E 核对脚本无需调整，1F 需统一取色期间的删除与剪切。
1A `f9660a7`、1B `c5c12d5`、1C `ce120af` 已验收，均未推送。1C 将严格联合类型 `ImageTab` 和当前图片 ID 状态提升到 `EditorShell`，`Inspector`/`LayerProperties` 改为受控标签；临时工具与折叠只卸载视图，不卸载标签状态。选中图片变化回到“变换”，项目替换因清空选择而重置；没有把标签写入 `Project`、自动保存或撤销历史。补充 `tests/project.spec.ts` 的临时工具、折叠、换图、同 ID 重开、不同项目、撤销/重做和未选中行拖排回归；冒烟脚本在进入裁剪前显式选择“变换”。

## C. 验证结果
旧版两条单测和 Edge 1+4 项均复现错误，见 `.tools/v2-1d-red`、`.tools/f-1d-red`。新核心 `pnpm.cmd test` 202/202，定向 ESLint 通过。新交互待 Edge 实测，以下为历史基线。
1C 定向 `project.spec.ts` 14/14；Edge 全量按文件串行拆分 176/176（四片原并行运行会出现已知宿主退出码 `4294967295`，串行拆分全部通过）。类型检查、Lint、Vitest 200/200、前端构建、Rust fmt、Rust 11/11、Tauri `--no-bundle` 和 `smoke-windows.mjs` 均通过。Vite 仍有主包超过 500 kB 的提示。完整记录见 [TESTING](docs/TESTING.md) 与[报告 26](速读报告/2026-12-28-26-临时工具标签验收.md)。

## D. 未完成事项与下一步
1. 查 Git 中 B/C 的实际改动，前台跑 `pnpm.cmd e2e tests/text-placement.spec.ts tests/phase3-text.spec.ts tests/phase3-regressions.spec.ts tests/project.spec.ts --workers=2 --reporter=dot --output=.tools/v2-1d`，关注折叠和分数 DPR。旧版失败证据不用重跑。
2. F/G 复验后收口 1D，接 1E 和 1F。不要给整个 `Inspector`、侧栏或 `LayerPanel` 增加 key。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。复用已核实的 1420 Vite。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。测试宿主偶发 `4294967295`，须以前台串行完整结果为准。旧工作树和用户剪贴板不得改动；根目录原 PDF 保持未跟踪。每次改本单同步双入口、检查点、路线、进度和当日新报告。
