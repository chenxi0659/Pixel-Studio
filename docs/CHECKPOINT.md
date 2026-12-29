# Pixel Studio 2.0 检查点 · 2026-12-29 · §12.2 已验收，§12.3 测试先行

[交接](../HANDOFF.md) · [报告 64](../速读报告/2026-12-29-64-单实例与重启通过.md) · [进度](PROGRESS.md) · [路线](ROADMAP.md) · [测试](TESTING.md)

- `main 6a358b7`，领先 33，未推送；本批补记录与新测试。上次 2G/2H 完整验收见 `git show e5f12b3:docs/CHECKPOINT.md`。
- Windows、Node 24.18、pnpm.cmd、Rust GNU 1.100.1、Edge。工具有 general/explore、Pirten 两款聊天模型，无公开硬并发上限。两名默认 general 共享目录只读：G/E 初审建议主窗口标记和会话互斥，A/F 分析自动保存。主线独占写入、桌面、Edge、Git 和文档。
- `7d16faa` 旧 EXE 8 秒后有第二主窗口。`6a358b7` 接入 `instance.rs`。G 提醒默认和显式同目录、相对路径可能不同锁，已统一。Rust 12、低优化级别 Tauri 构建、隔离 WebView2 两脚本通过，详见 TESTING。Windows 抢前台和模态弹窗未验。
- A/F 列出在途撤销和确认竞态，原五文件 61/61。新 F 只写 `tests/autosave-modes.spec.ts`，主线核对 8 例并跑首例，缺设置入口。三名均已结束。接 §12.3：先补 Rust 授权、TS 调度与关闭测试，再按交接落地。不要重复旧版检查。
