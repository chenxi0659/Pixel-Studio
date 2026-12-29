# Pixel Studio 2.0 检查点 · 2026-12-29 · 阶段 2E

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 46](../速读报告/2026-12-29-46-打码桌面构建.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 现场

- `main@32634f0` 续接时干净，领先 14，未推送。`git diff --name-status 312e95b..HEAD` 仅文档。Windows Tauri `--no-bundle` 已构建，`src-tauri/target/release` 下 exe 和 DLL 齐全。`scripts/smoke-windows.mjs` 补两点解码和拦截检查，未提交，`node --check` 通过。下一步直接跑交接 D 的脚本。两名默认 general 共享目录只读分析下一项树结构（核心/存档、面板/交互），无其他写入者。

- `main` 接手 `794e902`，2D 已验收 `58091e8`；2E `acbfbe0` 核心存档、`960d8b7` 剪贴板、`9ddaee1` 画布与输出、`312e95b` UI 和浏览器桌面用例，源码均已提交，未推送。原 PDF 和两份 pyc 已跟踪，不要改动；保留旧工作树和 `.tools/PixelStudio-Export-51fec7b`。
- Windows、`pnpm.cmd` 12.16.1（PowerShell 不可直接执行 pnpm.ps1），general/explore、Pirten 两个聊天模型，未公开并发上限。上一轮 A 预算、B 几何、C 面板、E 剪贴板已落盘。本轮两名默认 general 共享目录只读：F 独立验证选择、锁与组内剪切，G 审查手势和输出。主线独占写入、Edge、桌面、文档与 Git。
- `model.ts`、`core/references.ts` 以 `redaction:来源ID:局部ID` 解析独立子层，`core/store.ts` 选择不扩组，`Change` 排除 `redactions` 并在运行时保护。`project/manifest.ts` 仅带 `redactionLayers:1` 的 V2 启用 `layerState`。`canvas/redactionControls.ts` 已阻止预览时的键盘与剪贴板命令。`tests/migration.spec.ts` 已含重开、草稿和一万层，`scripts/smoke-windows.mjs` 已有新用例，尚未跑桌面。

## 验收与下一步

- 已修报告 40 的笔迹跳角，F 验出 `id/assetId` 和组内回贴失效，运行时拒绝改身份，剪贴板改用短期订阅。G 的顶栏导出、指针丢失、焦点已修：`redactionGesture` 临时门控、按指针取消、先提交字段再命中，重叠时优先当前子层。单测 376/376、Edge 专项 11/11、类型、Lint、前端、Rust 11 和 Python 模拟 15 通过，见 [TESTING](TESTING.md)。
- `312e95b` 全量 36 文件 239/239，`.tools/2e-final-` 后缀 `1a/1b/2/3a/3c/3d/4a/4b/5r1/5r2/5p/5new/5old/6ui/6files/6tabs` 的 16 份 `.last-run.json` 均 passed。中断输出 `1/3/3b/5a/5privacy/6project` 未计。`5f26481` 已同步 README、架构、决策和矩阵。只剩交接 D 的桌面验证。
- 旧程序无法读 V2。项目、草稿含原图。保留离线优先；系统原生对话框落盘、真实剪切、物理触控、完整中文 IME、多屏 DPI、压力、安装卸载、签名和远端 CI 不在已有结果内。
