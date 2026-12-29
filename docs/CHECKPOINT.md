# Pixel Studio 2.0 检查点 · 2026-12-29 · §12.3 续接与竞态复现

[交接](../HANDOFF.md) · [报告 65](../速读报告/2026-12-29-65-写入与关闭测试.md) · [进度](PROGRESS.md) · [路线](ROADMAP.md) · [测试](TESTING.md)

- `main 8a294d6`，领先 34，未推送。已有未提交 `src/model.ts`、`src/project/index.ts`、`src-tauri/src/main.rs`，随对应实现纳入。§12.2 验收见 `git show 8a294d6:docs/CHECKPOINT.md`，勿重跑修前检查。
- Windows、pnpm.cmd、Cargo、Node、Python 和 Edge。general/explore、Pirten 两款聊天模型，无公开硬并发上限。3 名默认 general 共享目录分文件：E 负责 Rust 授权和测试，C 负责 UI，F 追加 Edge 用例；主线独占 TS 调度、集成、Edge 执行、桌面、文档及 Git。
- 主线 `pnpm.cmd test src/project/autosave.test.ts src/native/index.test.ts --reporter=dot` 32/38，新增七例中六例修前失败。下步按交接实现：原生写完再确认、重新计算 dirty、移交授权，撤销回旧保存点也必须补写。尚未验收任何新功能。
