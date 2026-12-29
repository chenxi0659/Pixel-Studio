# Pixel Studio 2.0 · 2026-12-29 · §12.3 三档已接入，专项通过

[速读](QUICK_READ.md) · [报告 66](速读报告/2026-12-29-66-自动保存三档专项通过.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main b39bec9` 锁定旧行为，`aec85df` 已纳入续接的三份改动和完整接线。默认仅草稿，文件菜单可关闭或双写。只向当前桌面授权写入。同版草稿先提交，自动写成功后更新保存点；打开、手动保存、新建和关闭先暂停队列并等已发出的写入。未推送。

## C. 实测结果
主线类型、Lint、单测 408、前端构建、Rust fmt 和 17 项、Edge `autosave-modes` 15/15 通过。Edge 用模拟项目 IPC；桌面 EXE 仍是 §12.2。详见 [TESTING](docs/TESTING.md)。

## D. 下一步
1. 收 G 与 F2 独立复核，补边界；复用 `smoke-export-windows.mjs` 的临时目录和 PID 校验实测 `.pixproj` 磁盘内容与草稿。
2. 最终版本 Edge 全量、Tauri 构建、隔离 WebView2 `smoke-recovery.mjs` 和 `smoke-windows.mjs`。默认构建如中断可用报告 64 的参数。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
