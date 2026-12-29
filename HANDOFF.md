# Pixel Studio 2.0 · 2026-12-29 · §12.3 外部文件保护实测通过

[速读](QUICK_READ.md) · [报告 69](速读报告/2026-12-29-69-外部文件保护通过.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main 8d9f4ad` 修恢复基线、清理失败、配额与迟到事务；`c0390f0` 自动写和 Ctrl+S 在换入前验证文件身份及内容，冲突保留草稿、提示另存为。本机 EXE 已更新，未推送。

## C. 实测结果
类型、Lint、格式、单测 416/416、前端构建、Rust fmt 和 22/22、默认 Tauri 构建、`--autosave` 含同名替换保护通过。Edge 71/300（`.tools/as-final-` 的 modes、recovery、art、edits）。详见 [测试](docs/TESTING.md)。

## D. 下一步
1. G 修后复核确认原问题通过，补报外部冲突后撤销会误回旧保存点、关闭清理超时会误报草稿。先补回归修复，再以最终前端重跑全量。`as-final-draft` 中断不计。
2. 同一 EXE 跑 `node scripts/smoke-recovery.mjs src-tauri/target/release/pixel-studio.exe` 和 `smoke-windows.mjs`，核对共享的原生图片写入路径，更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
