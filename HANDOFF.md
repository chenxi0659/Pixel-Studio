# Pixel Studio 2.0 · 2026-12-29 · §12.3 Windows 双写与恢复通过

[速读](QUICK_READ.md) · [报告 77](速读报告/2026-12-29-77-桌面双写与恢复通过.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main 5e3c27f`：F 退出重试 `75608eb`，G 暂存失败同时原件变化 `5e3c27f`，两项均已修复复核。隔离脚本 `2125469`。无在途代码，未推送。

## C. 实测结果
Vitest 435、类型、Lint、前端构建、Rust fmt/24、Python 模拟 15、Edge 307/307 通过。`5e3c27f` 默认 Tauri 构建及同一 EXE 的 `--autosave`、`smoke-recovery.mjs` 通过，含替换后撤销和强退恢复。哈希及批次见 [测试](docs/TESTING.md)。

## D. 下一步
1. 不重建。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`，再 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe`（无选项，读回图片）。
2. 核对 EXE SHA-256 `8E1E5438…EB662B6C`、代码与 Git；更新说明、矩阵和阶段 3 起点。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
