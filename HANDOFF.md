# Pixel Studio 2.0 · 2026-12-29 · 2C 实现已在工作区，接整合复验

[速读](QUICK_READ.md) · [报告 18](速读报告/2026-12-29-18-引用改动续接.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
阶段 2C：统一 V1 对象类型和素材引用，隔离层、组和打码区域身份，旧项目不重写。复制、粘贴、组合、历史和存档均须保持引用有效且整批提交。

## B. 已完成改动
2A `a9dd789`、2B `ce17bce` 已验收。接手 `main@852cffb`，2C 已有 21 个改动文件，另有 `src/core/{references,copyLayers}.ts` 与 `tests/layer-references.{test,spec}.ts`，均未提交。store、剪贴板、存档、画布和 UI 已接入，保留并复核。未推送。

## C. 实测结果
2C 接手时类型通过，`layer-references` + `project/pack` + `native/paste` 单测 30/30。旧 `.tools/2c-qa-*` 结果早于 12:45 的代码改动，不计为最终验收。历史 2B Edge 208 与桌面通过，见[测试](docs/TESTING.md)。

## D. 下一步
1. 跑 `tests/layer-references.spec.ts`，核对紧凑清单、素材身份和复制失败原子性，合并 F/G、B/C 复核意见。无需重写 2C 或重验 2B。
2. 最终代码跑全量、桌面及隔离冒烟，记录各分片，提交。V2 迁移留给下一小阶段。

## E. 约束与排雷
`Project` 是唯一文档，保留图层列表挂载和 V1。项目和草稿含原图，选中导出排除未选遮挡。Edge 前台串行，退出 `4294967295` 时按文件拆开。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__`、触碰用户剪贴板或主动压缩、切换模型。改本单同步速读、报告、检查点、路线、进度。
