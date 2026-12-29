# Pixel Studio 2.0 · 2026-12-29 · 2C Edge 223/223，接桌面

[速读](QUICK_READ.md) · [报告 27](速读报告/2026-12-29-27-引用全量通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
阶段 2C：统一 V1 对象类型和素材引用，隔离层、组和打码区域身份，旧项目不重写。复制、粘贴、组合、历史和存档均须保持引用有效且整批提交。独立复核与 Edge 全量已完成，接桌面验证。

## B. 已完成改动
`main` 的存档 `44bf9e0`、交互与回收 `6343f9f`、指针修复 `fa857e9` 已提交，未推送。F、G 修后复核收齐，均已处理。

## C. 实测结果
`fa857e9` Vitest 312、类型、Lint、前端构建通过。Edge 35 文件 223/223，第 4、6 片中断后按文件拆跑已全部补齐，10 份结果均 passed。桌面脚本语法通过。Rust fmt 与 11 项、Python 模拟 15 项沿用报告 21。

## D. 下一步
1. 只接 `pnpm.cmd tauri build --no-bundle`，成功后 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`，确认新增组合剪切日志。勿重复审查、存档探针、清单、专项和 Edge。
2. 写入 2C 最终验收。V2 迁移留给下一小阶段。

## E. 约束与排雷
`Project` 是唯一文档，保留图层列表挂载和 V1。项目和草稿含原图，选中导出排除未选遮挡。Edge 前台串行，退出 `4294967295` 时按文件拆开。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__`、触碰用户剪贴板或主动压缩、切换模型。主线统一源码、Edge、Git 与文档。改本单同步速读、报告、检查点、路线、进度。
