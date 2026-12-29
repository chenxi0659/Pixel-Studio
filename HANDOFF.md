# Pixel Studio 2.0 · 2026-12-29 · §12.3 自动保存专项通过，接独立复核与全量

[速读](QUICK_READ.md) · [报告 72](速读报告/2026-12-29-72-迟到冲突与关闭专项.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
接手 `03bdbb5` 时 `file.conflict(destination)`、关闭超时回读、夹具及脚本隔离均已在工作区。核对合入 `0eab3a7`、`2125469`。`tests/autosave-close.test.ts` 为未跟踪的关闭专项，留给 F 独立补测；G 只读复核授权。未推送。

## C. 实测结果
类型、Lint、18 文件格式、3 个脚本语法、7 文件 92 单测通过。Edge 新清单 40 文件 305 项，`as72-modes` 完整通过 21 项。报告 71 的 Rust 23 和旧 71/300 仅历史，EXE 仍为 `c0390f0`。见 [测试](docs/TESTING.md)。

## D. 下一步
1. 收齐 F/G，审阅并提交关闭测试；按反馈修复复测。跑 Vitest、Rust、构建、Edge 其余 39 文件，若应用有变重新验证相关组。无需再接冲突回调。
2. 重建同一 EXE 依次跑 `smoke-export-windows.mjs --autosave`、`smoke-recovery.mjs`、`smoke-windows.mjs` 和原生图片写入；参数为 `src-tauri/target/release/pixel-studio.exe`，放在选项前。更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
