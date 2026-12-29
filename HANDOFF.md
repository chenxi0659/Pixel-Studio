# Pixel Studio 2.0 · 2026-12-29 · 3C 版本与预算

[速读](QUICK_READ.md) · [报告 91](速读报告/2026-12-29-91-预设版本与容量边界.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
阶段 3 预设蒙版。3C 对项目、草稿、子图与背景原图、打码状态、复制和历史做往返与失败隔离。约定见 [3C](docs/PHASE3.md#3c-存档约定)。

## B. 已完成改动
`main` `489eef2`，未推送。已有 V3 互斥载荷、背景与子图引用、打码标记、预算和打开/恢复前拦截。A 的 `src/core/copyLayers.ts`、`src/core/copyPresets.test.ts` 和 F 的 `tests/preset-archive.test.ts` 在工作区待集成。未开放预设编辑。

## C. 实测结果
3C 主线六套 81/81，F2 和主线预算 13/13，初版类型及局部 Lint 通过。Edge migration 10/11，开发服务器重载时错版项超时，单跑 1/1；需在稳定源码上全量验证。3A/3B 历史 314/314 见[实测](docs/TESTING.md)。

## D. 下一步
1. 审阅整合 A/F 三文件。补历史、内部剪贴板、Edge Worker + IndexedDB 往返和编辑器打开/恢复拒绝后原件隔离，G 独立复核。再跑 3C 全量。
2. 不重做 `ee0abfc` 的模板、探针、构建和 314 项；后续新版本批次另起目录，保留逐项清单。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
