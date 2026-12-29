# Pixel Studio 2.0 检查点 · 2026-12-29 · 2A 专项完成，接 2B

[工程交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md) · [报告 11](../速读报告/2026-12-29-11-整批导入与资源回收.md)

## 当前现场

- `main` 基线 `073182c`。已审接手的 21 文件并补齐整批回退和复制快照释放，2A 随本检查点提交，未推送。类型、Lint、前端构建（835.81 kB 有提示）、单测 232、Edge 专项 15 通过（`.tools/2a-import`）。`tests/edit-budget.test.ts` 为在途 2B，F 修前 1/7；原 PDF 未跟踪。
- [阶段 1](PHASE1.md) 已验收：最终 Edge 30 文件 194 项、Tauri `--no-bundle`、隔离 WebView2 冒烟通过，主 JS 835.45 kB 有大小提示。上一轮类型、Lint、单测 216、Rust fmt 和 11 项、Python 模拟 15 项通过。无需重复 1F 复现、清单或第四片。Edge 按 `TESTING` 的方案前台独立运行。
- general/explore 可用，Pirten 两个聊天模型，未公开硬并发上限与客户端请求路径。本轮并行四名默认 general，按文件隔离：G 只读审查 2A、A 和 B/C 只读分析 2B，F 只写 `tests/edit-budget.test.ts`；主线独占其他文件、Git、Edge、桌面。

## 下一步与风险

- G 查出部分导入与快照滞留，已修。A 复现既有层和 ZIP 增长风险，B/C 确认拒绝需要重同步 Fabric、保留裁剪、打码、取色与视口；接 [2B](../HANDOFF.md)。预算为 10,000 层、UTF-8 4 MiB、ZIP 含目录 256 MiB、最多 1,025 个不同素材，勿放宽 V1。还要处理单图片 10,001 个打码区及手工构造 V1 非规范数字重编码变长。
- 独立打码、引用重映射与版本迁移尚未实现；项目和草稿含原图，选中导出排除未选遮挡。
- 未验大项目渲染压力、真实多屏 DPI、完整中文 IME、物理长按及真实系统剪切、安装/卸载、签名、远端 CI。历史 `.tools/PixelStudio-Export-51fec7b` 保留。勿改用户剪贴板、旧工作树、原 PDF。Windows 用 `pnpm.cmd`，Playwright 自动启用 1420。
