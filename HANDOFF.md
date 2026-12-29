# Pixel Studio 2.0 · 2026-12-29 · §12.3 退出重试通过，接原生暂存失败

[速读](QUICK_READ.md) · [报告 73](速读报告/2026-12-29-73-退出重试保留旧稿.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
冲突和关闭 `0eab3a7`、隔离脚本 `2125469`。F 的退出失败重试复现 `451d594`，修复 `75608eb`。F/G 已返回。无遗留未跟踪文件，未推送。

## C. 实测结果
Vitest 435、F 独立复核 14、类型、Lint、前端构建、Rust fmt/23、Python 模拟 15 通过。Edge 旧专项 `as72-modes` 21；因应用有变，下一轮重新计。EXE 仍为 `c0390f0`。见 [测试](docs/TESTING.md)。

## D. 下一步
1. G 发现 `project.rs::write_project` 暂存失败可能掩盖目标已丢失。先做故障注入复现，确认目标变化才撤权，保留可重试错误。补迟到冲突时取消另存/打开。复核后按最终清单跑 Edge 全量。
2. 重建同一 EXE 依次跑 `smoke-export-windows.mjs --autosave`、`smoke-recovery.mjs`、`smoke-windows.mjs` 和原生图片写入；参数为 `src-tauri/target/release/pixel-studio.exe`，放在选项前。更新说明及矩阵。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
