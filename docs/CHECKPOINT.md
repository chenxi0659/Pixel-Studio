# Pixel Studio 2.0 检查点 · 2026-12-29 · 2G/2H 已验收

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 62](../速读报告/2026-12-29-62-右键与样式桌面验收.md) · [矩阵](UPGRADE_MATRIX.md) · [路线](ROADMAP.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 现场

- 分支 `main`，应用及用例基线 `169d923`，上次记录 `a9ce415`。写本检查点前工作区干净、领先 30，未推送；本次只提交文档，不提交 EXE。2A–2H 已验收。旧检查点见 `git show a9ce415:docs/CHECKPOINT.md`，分批经过见报告 56–62。
- Windows，Node 24.18、pnpm.cmd、系统 Cargo；工具提供 general/explore 和两个 Pirten 聊天模型，未公开硬并发上限。两名默认 general 共享目录只读：G/B 核对 Fabric、框选、输入、裁剪与蒙版，F/C 核对菜单和样式并做独立探针。主线独占文件写入、Edge、原生、文档和 Git。均已结束，无后台工作待收。
- 接手 `91699ac` 后核对五改一新，`598b7cf` 提交右键释放保护、拖动归属、Esc 后焦点。独立复核再发现七例，主线 `ca4918c` 用 Edge 全部复现，`169d923` 修复。详情见 [架构](ARCHITECTURE.md)、[决策](DECISIONS.md) 和 [操作说明](../README.md#图层右键菜单与样式)。

## 实现和验证

- `ui/LayerMenu.tsx` 共用画布与列表命令。`store.editGroupMember` 临时单选，属性和样式按成员，结构命令按组。`core/layerStyle.ts` 只传勾选的兼容字段，单次 `patchMany`。`WorkspaceCanvas` 按指针接管 Fabric 抬起，Esc、失焦、交叠等中断回滚。列表拖排、顶栏菜单与子菜单、防误删和焦点均有回归。
- 主线 `pnpm.cmd typecheck`、`lint`、十文件 Prettier、`test` 399/399、`e2e` 39 文件 284/284（18 批）、`build`、Rust fmt 与 11 项、Python 模拟 15 项、桌面脚本语法通过。F/C 独测 17/17，内存模拟默认与自定义样式各 128 组通过。测试命令、每批文件、失败与重跑详见 [TESTING](TESTING.md)。
- `pnpm.cmd tauri build --no-bundle` 与 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过，隔离 WebView2 验证组内透明度、三层粘贴和两次撤销后的实际 Worker 草稿、旧版恢复、4K 遮挡像素。新 EXE 位于 `src-tauri/target/release/`，同目录 DLL 需一起保留。
- 并跑 Ctrl+I 曾一次超时，完整 editor 9/9 与额外重复 3/3，原因未定。主 JS 886.76 kB 有体积提示。副笔、剪贴板用合成事件，原生保存请求截取后解码。未验物理多指、系统剪贴板、原生对话框落盘、完整中文 IME、多屏 DPI、连续压力、安装卸载、签名或远端 CI。

## 下一步

1. 核对 HEAD、未跟踪文件和 `169d923` 后的代码差异即可，2G/2H 不重复验收。§12.2 先做 Windows 重复启动隔离测试，入口 `src-tauri/src/main.rs`。当前一个 `main` 窗口，草稿 Web Lock 无法限制第二进程。验收：第二次启动唤回原窗口，项目、历史、未保存状态和草稿保持；退出后可重启。开发、CI 和桌面冒烟不得干扰用户实例。
2. §12.3 三档自动保存另行开发，先固定打开、另存、换项目、恢复与关闭时的授权和写入顺序；未授权或恢复来的项目不能静默覆盖文件，失败保留可恢复状态。`Project` 仍是唯一文档，旧程序不读 V2。项目和草稿含原图，分享前检查遮挡。
3. 不改旧工作树、`.tools/PixelStudio-Export-51fec7b`、原 PDF 和已跟踪的 pyc；Python 用 `-B`。不推送、不发布。每次更新根交接单另增带本地日期和当日下一序号的速读报告。
