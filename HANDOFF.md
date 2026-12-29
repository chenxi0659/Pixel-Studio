# Pixel Studio 2.0 · 2026-12-29 · 1D 联调，隔离项目重开测试

[速读](QUICK_READ.md) · [报告 01](速读报告/2026-12-29-01-落点联调与草稿隔离.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1D。只在画布有效单击后创建文字，自动聚焦，平移和取消无副作用，创建与输入各一步。

## B. 已完成工作
`main@418d62a`，领先远端 12 个提交，未推送。1D 在工作区：已核实 B/C 的 `attachTextPlacement`、导航取消、`EditorShell` 展开和工具栏均已落地，`model.Tool`、`store.addText(point)`、旧测试迁移和 `smoke-windows.mjs` 新检查也已在场。主线将 `project.spec.ts` 首例重开改为全新浏览器上下文，隔离自动草稿。F/G 独立测试与审查，C/A 已只读核对 1E/F。
1A `f9660a7`、1B `c5c12d5`、1C `ce120af` 已验收，均未推送。1C 将严格联合类型 `ImageTab` 和当前图片 ID 状态提升到 `EditorShell`，`Inspector`/`LayerProperties` 改为受控标签；临时工具与折叠只卸载视图，不卸载标签状态。选中图片变化回到“变换”，项目替换因清空选择而重置；没有把标签写入 `Project`、自动保存或撤销历史。补充 `tests/project.spec.ts` 的临时工具、折叠、换图、同 ID 重开、不同项目、撤销/重做和未选中行拖排回归；冒烟脚本在进入裁剪前显式选择“变换”。

## C. 验证结果
`pnpm.cmd typecheck`、`lint`、`test` 205/205；Edge 四文件首轮 37/38，文字专项 5 项均过。项目重开被同一配置的“恢复本地草稿”对话框拦住（`.tools/v2-1d`），改测试前串行重试 14/14。隔离后待复验。以下为历史基线。
1C 定向 `project.spec.ts` 14/14；Edge 全量按文件串行拆分 176/176（四片原并行运行会出现已知宿主退出码 `4294967295`，串行拆分全部通过）。类型检查、Lint、Vitest 200/200、前端构建、Rust fmt、Rust 11/11、Tauri `--no-bundle` 和 `smoke-windows.mjs` 均通过。Vite 仍有主包超过 500 kB 的提示。完整记录见 [TESTING](docs/TESTING.md) 与[报告 26](速读报告/2026-12-28-26-临时工具标签验收.md)。

## D. 未完成事项与下一步
1. 复验隔离后的项目重开与 1D，收取 F/G 结果。旧版失败证据与 B/C 盘点不用重复。后台 Vite 首次启动退出 4294967295，可让 Playwright 自带 webServer 按需启动 1420。
2. F/G 复验后收口 1D，接 1E 和 1F。不要给整个 `Inspector`、侧栏或 `LayerPanel` 增加 key。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。测试宿主偶发 `4294967295`，以前台串行完整结果为准。旧工作树和用户剪贴板不得改动；根目录原 PDF 保持未跟踪。每次改本单同步双入口、检查点、路线、进度和当日新报告。
