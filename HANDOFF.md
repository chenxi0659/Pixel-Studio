# Pixel Studio 2.0 · 2026-12-29 · 2B 专项通过，接全套验收

[速读](QUICK_READ.md) · [报告 14](速读报告/2026-12-29-14-既有层保护专项通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
阶段 2B：既有层修改、文字和滑块预览拒绝超限时，保留最后有效状态、输入会话、选择、工具、历史、保存点和草稿；界面与画布同步回退。

## B. 已完成改动
2A `a9dd789`，2B 随本单提交，未推送。统一候选检查、UTF-8/ZIP 增量、裁剪/打码/取色和 Fabric 回退；已修解锁、特殊 V1 的撤销草稿、剪切预检及文字选区。桌面脚本新增超长文字与选区替换步骤。

## C. 实测结果
类型、Lint、单测 258、Edge 专项 11、前端构建（838.15 kB 大小提示）、Rust fmt 和测试 11、Python 模拟 15 通过。F 已独立复核剪切快照与草稿。清单 34 文件 208 项。无需重跑修前用例，见[测试](docs/TESTING.md)。

## D. 下一步
1. `pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/2b-qa-N` 前台逐片，核对总数。尚未开始。
2. `pnpm.cmd tauri build --no-bundle`，`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`。核实新文字断言后接 2C 对象引用。

## E. 约束与排雷
`Project` 是唯一文档，保留图层列表挂载和 V1。项目和草稿含原图，选中导出排除未选遮挡。Edge 前台串行，退出 `4294967295` 时按文件拆开。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__`、触碰用户剪贴板或主动压缩、切换模型。改本单同步速读、报告、检查点、路线、进度。
