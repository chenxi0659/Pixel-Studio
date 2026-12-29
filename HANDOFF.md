# Pixel Studio 2.0 · 2026-12-29 · §12.3 Edge 307/307，接 Windows

[速读](QUICK_READ.md) · [报告 76](速读报告/2026-12-29-76-自动保存全量通过.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main 5e3c27f`：F 退出重试 `75608eb`，G 暂存失败同时原件变化 `5e3c27f`，两项均已修复复核。隔离脚本 `2125469`。无在途代码，未推送。

## C. 实测结果
Vitest 435、类型、Lint、前端构建、Rust fmt/24、Python 模拟 15 通过。Edge 全量 307/307，19 份完整结果与 40 个测试文件核对通过。应用、脚本与用例同 `5e3c27f`，无需重跑。EXE 仍为 `c0390f0`。批次见 [测试](docs/TESTING.md)。

## D. 下一步
1. `pnpm.cmd tauri build --no-bundle`，记录新 EXE 和哈希。先 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --autosave`，检查真实冲突后撤销仍为未保存。
2. 用同一 EXE 依次跑 `smoke-recovery.mjs`、`smoke-windows.mjs` 和无选项 `smoke-export-windows.mjs`；均用 node 加 scripts/ 前缀和同一路径参数。更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
