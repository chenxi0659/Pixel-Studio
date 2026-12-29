# Pixel Studio 2.0 · 2026-12-29 · §12.2 已验收，§12.3 开工

[速读](QUICK_READ.md) · [报告 64](速读报告/2026-12-29-64-单实例与重启通过.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main`，`7d16faa` 修前复现，`6a358b7` 实现 Windows 登录会话内按配置互斥与唤回，已更新本机 EXE。F 补 `tests/autosave-modes.spec.ts` 八例，随本记录提交，未推送。

## C. 实测结果
Rust 12/12，`pnpm.cmd tauri build --no-bundle -- -j 1 --config 'profile.release.package.pixel-studio.opt-level=1'`、`smoke-recovery.mjs` 和 `smoke-windows.mjs` 均通过。默认编译数次中断。§12.3 旧单测基线 61/61，新测试首例缺设置入口，如预期失败。见 [TESTING](docs/TESTING.md)。

## D. 下一步
1. 接入 `project.rs` 当前授权、`autosave.ts` 串行写、`useRecovery` 与 `main.tsx` 的模式、关闭和编辑互斥、文件菜单。先锁定撤销到旧保存点、切换、关闭和另存失败测试。
2. 跑新增八例和既有回归。成功写入按实际快照更新保存点，双写保留同版恢复数据到正常退出。失败保留未保存状态和草稿。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
