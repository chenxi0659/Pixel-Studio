# Pixel Studio 2.0 · 2026-12-29 · §12.3 续接，已锁定写入与关闭测试

[速读](QUICK_READ.md) · [报告 65](速读报告/2026-12-29-65-写入与关闭测试.md) · [检查点](docs/CHECKPOINT.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
§12.3 默认仅草稿，补关闭和双写，用户明确授权后才可写项目。同一目标按顺序写入，旧项目与草稿恢复不继承覆盖权。

## B. 已完成改动
`main 8a294d6` 已含八例。续接确认 `src/model.ts` 三档与状态、`src/project/index.ts` 返回版本、`src-tauri/src/main.rs` 注册两个命令都已在工作区，保留并接入。本批主线补调度和关闭测试；E 只写 project.rs，C 只写 src/ui，F 只补 autosave-modes.spec.ts。未推送。

## C. 实测结果
§12.2 的 EXE 和脚本历史验收见 [TESTING](docs/TESTING.md)。本轮修前 autosave 和 native/index 单测 32/38，6 个新增断言失败，缺项目写入、暂停和关闭前等待。

## D. 下一步
1. 主线实现 autosave、native/project、guardClose 和 useRecovery/main 接线。已发出的项目写入完成后再读取保存点，未发出的可取消；不因普通草稿事务阻塞新建。
2. 收齐 E/C/F 并核对差异，专项、独立复核、全量和隔离桌面。失败保留未保存状态和草稿。

## E. 约束与排雷
不重复上述复现。`Project` 唯一文档。草稿与项目含原图。使用 `pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送、发布、主动压缩或换模型。小节点同步交接、速读、递增报告、检查点、路线和进度。
