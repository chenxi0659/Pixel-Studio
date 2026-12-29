# Pixel Studio 2.0 检查点 · 2026-12-29 · 阶段 2E

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 41](../速读报告/2026-12-29-41-贴边缩放与组内回贴.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 现场

- `main` 接手 `794e902`，2D 已验收 `58091e8`（327 单测、228 Edge、Tauri 与 WebView2）；2E `acbfbe0` 核心存档、`960d8b7` 剪贴板，未推送。画布、UI、输出和浏览器桌面用例在工作区，未提交。原 PDF 和两份 pyc 已跟踪，不要改动；保留旧工作树和 `.tools/PixelStudio-Export-51fec7b`。
- Windows、`pnpm.cmd` 12.16.1（PowerShell 不可直接执行 pnpm.ps1），general/explore、Pirten 两个聊天模型，未公开并发上限。上一轮 A 预算、B 几何、C 面板、E 剪贴板已落盘。本轮两名默认 general 共享目录只读：F 独立验证选择、锁与组内剪切，G 审查手势和输出。主线独占写入、Edge、桌面、文档与 Git。
- `model.ts`、`core/references.ts` 以 `redaction:来源ID:局部ID` 解析独立子层，`core/store.ts` 选择不扩组，`Change` 排除 `redactions` 并在运行时保护。`project/manifest.ts` 仅带 `redactionLayers:1` 的 V2 启用 `layerState`。`canvas/redactionControls.ts` 已阻止预览时的键盘与剪贴板命令。`tests/migration.spec.ts` 已含重开、草稿和一万层，`scripts/smoke-windows.mjs` 已有新用例，尚未跑桌面。

## 验收与下一步

- 已修报告 40 的笔迹跳角，F 验出 `id/assetId` 和组内回贴失效，运行时拒绝改身份，剪贴板改用短期订阅。单测 376/376、Edge 回贴 1/1、类型、Lint、前端、Rust 11 和 Python 模拟 15 通过，见 [TESTING](TESTING.md)。G 的多输入设备顶栏导出、指针丢失和焦点见交接 D。`.tools/2e-qa-1` 的 43/43 属修前；修后重列重跑。全量和桌面待验。
- 旧程序无法读 V2。项目、草稿含原图。保留离线优先；系统原生对话框落盘、真实剪切、物理触控、完整中文 IME、多屏 DPI、压力、安装卸载、签名和远端 CI 不在已有结果内。
