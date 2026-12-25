# Pixel Studio 接手检查点 · 2026-12-25 晚

**Phase 3 数字序号标记已完成本地验收。下一小阶段建议开发取色器。** 单图打码、文字、基础标注和画笔均已交付。仍仅支持 1× PNG，未保存的编辑状态会在关闭后丢失。

## 恢复现场

- Windows 本机 D:\PixelStudio，main。开工时工作区干净，基线 c758404。功能及测试最终提交 748159e，随后为本次文档提交。代码已在本地合入，无待合并源码。本轮未推送，远端跟踪基线 6d61588，保护所有本地提交。上一检查点见 git show c758404:docs/CHECKPOINT.md。
- 运行 git status -sb 和 git log -12 --oneline 核对。阅读 [AGENTS](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品 §5.8](PRODUCT.md)。不要覆盖本地修改。
- Node 24、pnpm.cmd 12.16.1、系统 Rust GNU 1.100.1。PowerShell 可将 $HOME/.cargo/bin 加入 PATH，pnpm.cmd tauri dev 启动。Playwright 共用 localhost:1420，避免并行开多套 runner。共用 node_modules junction 的 worktree 用 node_modules/.bin 下的工具，避免重复安装。
- 本机开发版 .tools/PixelStudio-Marker-748159e/pixel-studio.exe 与 release 哈希一致，同目录含必需的 WebView2Loader.dll。保留旧画笔版，未覆盖。

## 已交付与决策

- N 连续放置，按下预览、松手提交，Esc 取消当前手势，V 退出。用户可输入 1..9999 整数，直径 16..512 像素，支持调色、旋转与不透明度。默认编号按包含隐藏和锁定层的最大编号加一，有 9999 时找最小空缺，手动或复制允许同号。
- src/model.ts 定义 Layer.marker、MarkerStyle 与工具。src/marker.ts 负责编号、对比度和居中绘制，src/render.ts 供 Fabric 和 PNG 共用。src/core/store.ts 管理历史、改名及圆形约束。src/canvas/annotation.ts 处理手势，engine.ts 处理缩放锚点。src/ui/MarkerPanel.tsx 提供属性。细节见 [DECISIONS](DECISIONS.md)。
- badgecanvas 和 badgeui 分别用独立 worktree，badgeqa 写 5 项独立测试，badgereview 只读审查。主智能体修复副本改号后的名称同步和组缩放触底时固定端漂移，添加回归并完成验收。

## 验证与限制

- 类型、lint、Vitest 74/74、Edge 68/68、前端构建、Rust 1/1、Tauri 无安装包构建及 WebView2 4K 连续放置与改号实测通过，见 [TESTING](TESTING.md)。
- 16 像素直径的四位数较小，可放大直径。含标记的组会受直径上下限约束。未验证真实触控、跨屏 DPI、安装包或远程 CI。Vite 大分块提示仍在。

## 下一步

建议按 PRODUCT §5.8 开发取色器。先明确取样范围、透明像素语义及颜色应用方式。建议验证在不同缩放与平移下准确拾色，导出合成颜色与取色结果一致，避免采到透明棋盘、手柄和辅助线。覆盖 Esc 取消、颜色应用历史和已有标注回归。按 AGENTS 分工，独立测试与审查，结束时更新本文件与 PROGRESS 并提交。后续还有图片调整、装饰和拼图。
