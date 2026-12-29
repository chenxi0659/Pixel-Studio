# Pixel Studio 2.0 · 2026-12-29 · §12.3 原生授权失效通过，接自动写入

[速读](QUICK_READ.md) · [报告 71](速读报告/2026-12-29-71-冲突授权与迟到写入.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main bcf5433` 已收齐三份补测。在途：`project.rs`、`native/project.ts` 统一 `PROJECT_CHANGED`，旧授权即使原件放回也失效；store、useRecovery、main 和 UI 已接手动冲突。桌面脚本隔离和关闭超时分文件进行。未推送。

## C. 实测结果
Rust fmt、23/23，原生桥与保存点 17/17，手动冲突 Edge 1/1。自动写入的迟到冲突尚未接入。新清单 40 文件 305 项。旧 71/300 仅历史，EXE 仍为 `c0390f0`。见 [测试](docs/TESTING.md)。

## D. 下一步
1. 在 `autosave.ts` 接 `file.conflict(destination)`，已发出的写入即使撤销或暂停也要认领冲突；合入 A/F 关闭超时修复，补齐测试夹具。先跑专项，再独立复核、全量。
2. 重建同一 EXE 依次跑 `smoke-export-windows.mjs --autosave`、`smoke-recovery.mjs`、`smoke-windows.mjs` 和原生图片写入；参数为 `src-tauri/target/release/pixel-studio.exe`，放在选项前。更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
