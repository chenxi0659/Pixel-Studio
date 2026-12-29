# Pixel Studio 2.0 · 2026-12-29 · §12.2 开工

[速读](QUICK_READ.md) · [报告 63](速读报告/2026-12-29-63-重复启动复现.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
Windows 再启动唤回原窗口，保持项目、撤销、未保存状态与草稿；正常退出和强退后能重启。

## B. 已完成改动
`main e5f12b3` 代码比对 `169d923` 无差异，2G/2H 不复验。`scripts/smoke-recovery.mjs` 改读 V2，并加入最小化和重复启动回归。未推送。

## C. 实测结果
`node scripts/smoke-recovery.mjs src-tauri/target/release/pixel-studio.exe` 旧版报 `Second editor window opened`，8 秒后仍有第二主窗口。测试程序清理自己的进程和临时配置。既往验收见报告 62。

## D. 下一步
1. 修 `src-tauri/src/main.rs` 启动门控与唤回，隔离开发/CI/临时配置。构建后跑上述脚本与 `smoke-windows.mjs`。
2. §12.3：默认仅草稿，补关闭和双写。先测授权、另存、打开、换项目、恢复、关闭、失败、撤销和竞争，保护 V1 原件。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
