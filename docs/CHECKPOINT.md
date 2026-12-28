# Pixel Studio 接手检查点 · 2026-12-28 · 2.0 初审

**当前任务：** [首次审查](../HANDOFF.md) → 需求矩阵与阶段 1 计划 → 首项交互回归和实现。`main` 从 `02b43fc` 接手，用户要求原样纳入长期方案，未跟踪 PDF 保留；在途为基线与接手文档，未推送。`QUICK_READ.md` 原先不存在，已[新建](../QUICK_READ.md)。类型、lint、Vitest 200、Rust 11、fmt、Python 15 和前端构建通过，Edge 与桌面构建待结果。A/B/C/E 分别只读核查核心、画布、界面与原生，主线复核及提交。当前无运行时代码改动。

## 以下为旧版验收依据（历史，非当前排期）

## 现场

- `D:/PixelStudio`，`main`。接手 `da88bcd`，应用代码 `51fec7b`，交接 `e7886e7`，说明及桌面记录 `eb5a3b7`，隔离脚本 `61eb8ed`，读回记录 `f460cce`，脚本复审补测 `17761aa`。本次仅提交收尾文档。接手的 README、架构、决策和两份剪贴板脚本全部整合，无待合并代码。仅本地，未推送、未发布。历史检查点见 `git show f460cce:docs/CHECKPOINT.md`，其中的旧待办已关闭。
- 本机 Windows 开发版 `.tools/PixelStudio-Export-51fec7b/pixel-studio.exe`（23,095,206 字节）与 release 文件一致，旁边的 `WebView2Loader.dll` 必须保留。哈希见 [TESTING](TESTING.md)。旧工作树包含早期分支和未提交文件，尤其 `.tools/png-area` 已由主线整合，勿覆盖、清理或再次合并。PowerShell 用 `pnpm.cmd`，开发服务器用 1420，先检查能否复用。
- 接手以来只改测试工具和文档。若 `git diff 51fec7b -- src src-tauri tests package.json pnpm-lock.yaml` 为空且构建配置未变，沿用下表，不要因旧日志或接手切换而重跑 Phase 4。`.tools` 为本机证据，不随 Git 分发。

## 交付与决策

- `src/project`、`src/native/project.ts`：自包含 `.pixproj`、本地草稿、强退恢复已验收。恢复不复用原文件授权。草稿与项目都含打码前原图。
- `src/export/{geometry,selection,image,formats}.ts`、`src/ui/ExportDialog.tsx`、`src-tauri/src/image_export.rs`：倍率与精确尺寸、整板/区域/选中范围、PNG、白底 JPEG、透明 WebP、质量 1–100，默认 90。Ctrl+E 保持整板 1× PNG。离屏上限 8192 px / 33,554,432 像素。选中导出仅保留实际选中层，分享前确认遮挡。
- `src/native/clipboard.ts`：系统复制固定 PNG，超时仍可能写入。系统响应前禁止再次复制图片和复制、剪切图层。`scripts/smoke-clipboard-windows.{py,mjs}` 仅在非交互站运行，先验窗口、任务归属、空剪贴板和驱动授权，只清理存活测试浏览器的内容。其他程序可共享同一非交互站，须避免并发使用。绝不改用户剪贴板。

## 验收证据

|范围|已核实结果|
|---|---|
|同版构建|`51fec7b` 的类型、lint、Vitest 200/200、Rust 11/11、fmt、前端和 Tauri `--no-bundle` 构建通过。主 JS 831.43 kB，保留体积提示。|
|Edge|`.tools/final4-51fec7b-{1..5}/.last-run.json` 五份均 passed，清单 158 项、27 文件。F 的独立交互 6/6，`.tools/resume51-f/result.log`。|
|Windows 副本|`.tools/final4-51fec7b-{native,4k,recovery}.log`：实际保存三格式 × 两范围，6/6 解码和像素通过，4K 编辑、撤销、强退重启恢复及关闭异常通过。|
|隔离复制|`python -B scripts/test_smoke_clipboard_windows.py` 最终 15/15，Node 语法及 Prettier 通过。`.tools/final4-51fec7b-clipboard-final.log` 为最终脚本读回测试浏览器持有的 128×64 PNG，透明、红色、绿色 Alpha 128 正确。`.tools/final4-51fec7b-kill.log` 为强退测试驱动及互斥检查。未打开用户剪贴板。|

本次使用 3 名默认模型 general，工具未公开并发上限，最多同时 2 名。F 独立实测说明（临时目录）；G 只读审查，指出驱动退出后可能残留进程、清理等待过短，复审另验 7 个模拟场景；E 单独新增 Python 失败测试。主线整合说明、以 Windows Job 约束进程树、拆分超时、补启动与清理顺序回归并运行桌面实测。未实测断电、系统永久阻塞、连续大图内存峰值或真实多屏 DPI 切换。本轮未验证远程 CI、安装包、签名。

## 旧版压力测试要求（保留至新计划性能验收）

1. Phase 5 第一批：按 [PRODUCT §8](PRODUCT.md) 用合成素材和独立配置建立可复跑的大图基线。先 3840×2160，再 7680×4320。测量启动、导入、编辑与撤销、连续导出、清空项目后内存回落。记录机器、轮次、耗时、测试进程树内存和失败原因；先测后决定是否优化。
2. 验收须检查输出尺寸与采样像素、历史和未保存状态，超限请求在分配大画布前拒绝，失败后仍能编辑。先设资源停止条件，勿在用户配置下做极限压测。后续覆盖 125%/150%/200% DPI 下的命中、裁剪和小窗口可用性。不得擅自推送或发布。
