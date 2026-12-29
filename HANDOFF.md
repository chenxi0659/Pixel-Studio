# Pixel Studio 2.0 · 2026-12-29 · §12.3 复核通过，Edge 89/307

[速读](QUICK_READ.md) · [报告 74](速读报告/2026-12-29-74-暂存失败与外部修改.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main 5e3c27f`：F 退出重试 `75608eb`，G 暂存失败同时原件变化 `5e3c27f`，两项均已修复复核。隔离脚本 `2125469`。无在途代码，未推送。

## C. 实测结果
Vitest 435、类型、Lint、前端构建、Rust fmt/24、Python 模拟 15 通过。Edge 40 文件 307 项，`.tools/as74-` 的 `modes/recovery/art1/art2` 完整通过 11 文件 89 项，`art` 中断不计。EXE 仍为 `c0390f0`。批次见 [测试](docs/TESTING.md)。

## D. 下一步
1. `pnpm.cmd e2e tests/editor.spec.ts --workers=1 --reporter=dot --output=.tools/as74-editor`。按文件名字母序从 editor 起接剩下 29 文件，跳过已验 migration 和 phase4-recovery。每批约 20 项。
2. 重建同一 EXE 依次跑 `smoke-export-windows.mjs --autosave`、`smoke-recovery.mjs`、`smoke-windows.mjs` 和原生图片写入；参数为 `src-tauri/target/release/pixel-studio.exe`，放在选项前。更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
