# Pixel Studio 2.0 · 2026-12-29 · §12.3 冲突后撤销已复现

[速读](QUICK_READ.md) · [报告 70](速读报告/2026-12-29-70-冲突后撤销复现.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
接手 `main 9d1068f`，应用 `c0390f0`。三份已有未提交补测为 `tests/autosave-modes.spec.ts`、`tests/autosave-boundaries.test.ts`、`scripts/smoke-autosave.mjs`，已核对并沿用。磁盘保护已通过，未推送。

## C. 实测结果
修前 Edge 两例均在撤销到宽 320 时丢失「未保存」，`.tools/as70-conflict-before`。新清单 40 文件 302 项。旧 71/300 仅历史，旧 EXE 未含本轮修复。见 [测试](docs/TESTING.md)。

## D. 下一步
1. 主线修冲突后旧授权及保存点失效，A/F 修 `autosave.ts` 关闭清理超时，E/G 只读核对。先跑专项，再用最终代码跑全量。
2. 重建同一 EXE 依次跑 `smoke-export-windows.mjs --autosave`、`smoke-recovery.mjs`、`smoke-windows.mjs` 和原生图片写入；参数为 `src-tauri/target/release/pixel-studio.exe`，放在选项前。更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
