# Pixel Studio 2.0 检查点 · 2026-12-29 · §12.2 开工

[交接](../HANDOFF.md) · [报告 63](../速读报告/2026-12-29-63-重复启动复现.md) · [进度](PROGRESS.md) · [路线](ROADMAP.md) · [测试](TESTING.md)

- `main e5f12b3` 接手时干净、领先 31，未推送；对照 `169d923` 应用与测试无差异。上次完整验收见 `git show e5f12b3:docs/CHECKPOINT.md`。本批只提交复现脚本和交接记录。
- Windows、Node 24.18、pnpm.cmd、Rust GNU 1.100.1、Edge。工具有 general/explore、Pirten 两款聊天模型，无公开硬并发上限。两名默认 general 共享目录只读：G/E 初审建议主窗口标记和会话互斥，A/F 分析自动保存。主线独占写入、桌面、Edge、Git 和文档。
- `scripts/smoke-recovery.mjs` 校验 V2 与测试子进程，旧 EXE 最小化后重复启动 8 秒仍有第二主窗口，修前失败已确认。重启和唤回尚未通过。接 Windows 入口门控、开发与 CI 配置隔离、构建和上述脚本；验收要求见交接。§12.3 尚未开发。
