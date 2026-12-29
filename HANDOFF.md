# Pixel Studio 2.0 · 2026-12-29 · §12.3 桌面验收准备

[速读](QUICK_READ.md) · [报告 67](速读报告/2026-12-29-67-桌面验收范围.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main aec85df` 接入三档；上一会话暂存的七份记录已单独提交 `eea7293`。已查 `smoke-export-windows.mjs`、`smoke-save-dialog.ps1`、`project.rs`、`tests/draft-record.ts`，可直接复用目录、PID、窗口校验与草稿读取。未推送。

## C. 实测结果
历史专项见 [TESTING](docs/TESTING.md) 报告 66，项目 IPC 为模拟。续接只清点了 Edge 全量 40 文件 299 项，未计通过。桌面 EXE 仍是 §12.2。

## D. 下一步
1. G 只读审查，F2 仅可加 `tests/autosave-boundaries.test.ts`，等本会话结果。主线加 `smoke-export-windows.mjs --autosave` 专项，测试目录只允许新建两个固定文件名，对比磁盘、草稿和原图。
2. 最终版本 Edge 全量、Tauri 构建、隔离 WebView2 `smoke-recovery.mjs` 和 `smoke-windows.mjs`。默认构建如中断可用报告 64 的参数。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
