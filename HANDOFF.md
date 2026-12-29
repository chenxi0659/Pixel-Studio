# Pixel Studio 2.0 · 2026-12-29 · §12.3 双写实测与边界复现

[速读](QUICK_READ.md) · [报告 68](速读报告/2026-12-29-68-双写实测与覆盖风险.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main a6d27f5` 已加 Windows `--autosave` 专项，复用目录、PID 与窗口保护。G 与 F2 结果已收齐。新增失败用例见 [测试](docs/TESTING.md)。未推送。

## C. 实测结果
默认 Tauri 构建成功，EXE 对应 `aec85df`，临时 `.pixproj` 三档、原图、撤销重做、另存与新建通过。新增外部替换用例确认会覆盖同名文件。F2 六项 2/6；Edge 新 V1 例 0/1。勿重跑修前检查，暂勿在真实项目启用双写。

## D. 下一步
1. 主线修复 `autosave.ts` 恢复基线、双写后失败与撤销、清理失败状态。E 独占 `project.rs`、`atomic_write.rs` 校验外部更改，主线已加 Windows 文件 API feature 并负责冲突提示。
2. 修后专项、全量、默认 Tauri 构建，再跑 `smoke-export-windows.mjs <exe> --autosave`、`smoke-recovery.mjs`、`smoke-windows.mjs`。Edge 清单需纳入 V1 新例。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
