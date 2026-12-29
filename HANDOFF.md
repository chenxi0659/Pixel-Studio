# Pixel Studio 2.0 · 2026-12-29 · 2G/2H 已验收

[速读](QUICK_READ.md) · [报告 62](速读报告/2026-12-29-62-右键与样式桌面验收.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
[任务书 §6.3、6.4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) 已完成：画布和列表右键共用命令，组内属性独立，七类样式可选，批量粘贴一步撤销。下一项 §12.2 验收目标：再次启动不创建第二个编辑窗口、不改当前项目和草稿，退出后可重开。

## B. 已完成改动
`main` 应用 `169d923`，验收记录 `a9ce415`，此次仅文档，未推送。`LayerMenu`、`StylePicker`、`core/layerStyle.ts` 和 `store.editGroupMember` 已落地。`598b7cf` 接入 `WorkspaceCanvas` 与焦点恢复；`ca4918c` 七项复现，`169d923` 修复顶栏误删、列表误排、框选取消、输入与首拖、抬起被截断、裁剪和蒙版内移被副指针打断。两名独立复核均结束。

## C. 实测结果
- `pnpm.cmd typecheck`、`lint`、`test --reporter=dot` 399/399、`e2e` 分批 284/284（39 文件 18 份完整结果）、`build`、10 文件格式、Rust fmt 和 11 项、Python 模拟 15 项均通过。Ctrl+I 等待窗口一次超时，拆跑 9/9、另复验 3/3，原因未定。主 JS 886.76 kB 有体积提示。
- `pnpm.cmd tauri build --no-bundle` 和 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过。新 EXE 已替换本机 2F。隔离 WebView2 验证两处菜单、置底置顶、组内改透明度、仅粘贴透明度至三层及分别撤销后的草稿，还有 4K 打码与 V1 恢复、V2 写入。未操作系统剪贴板或原生保存窗口。

## D. 下一步
1. 先做 §12.2。`src-tauri/src/main.rs` 当前只配置一个窗口，`useRecovery` 的 Web Lock 只保护草稿。用隔离配置复现双启动，补 Windows 单实例与唤回；验证未保存内容、快捷重启和测试进程隔离，不能误关用户窗口。
2. 再做 §12.3。以现有仅恢复草稿为默认，补关闭、仅恢复、恢复加自动写项目三档。先给 `src/project/autosave.ts`、`useRecovery.tsx`、`src/main.tsx`、`src-tauri/src/project.rs` 补授权与竞争测试。仅向用户已授权目标写入，验证另存、换项目、恢复、关闭、写入失败、撤销到保存点，保留旧 V1 原件。

## E. 约束与排雷
接手按规范核对 Git 与未跟踪文件。`git diff --exit-code 169d923 -- src src-tauri tests scripts package.json pnpm-lock.yaml` 已通过，基线相同就跳过 2G/2H 的复现、全量和桌面验证。`Project` 唯一文档；项目与草稿含原图，选中导出排除未选遮挡。用 `pnpm.cmd`，Edge 前台逐批，`4294967295` 按文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、用系统剪贴板、主动压缩或换模型。每个验收节点同步交接、速读、递增报告、检查点、路线和进度。
