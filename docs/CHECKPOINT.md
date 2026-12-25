# Pixel Studio 接手检查点 · 2026-12-25 傍晚

**Phase 3 画笔与荧光笔已完成本地验收。建议下一小阶段开发数字序号标记。** 已完成单图打码、可编辑文字、箭头、直线、矩形与椭圆。仍仅导出 1× PNG，关闭前注意项目尚不能保存。

## 恢复现场

- Windows 本机 D:\PixelStudio，main。开工时工作区干净，基线 c72c2f9。代码及测试最终提交 86236a3，随后为本次文档提交。尚未推送，远端跟踪基线 6d61588，含上一阶段在内均需保留。旧交接可用 git show c72c2f9:docs/CHECKPOINT.md。
- 运行 git status -sb 和 git log -12 --oneline 核对。阅读 [AGENTS](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品 §5.8](PRODUCT.md)。不要覆盖本地修改。
- Node 24、pnpm.cmd 12.16.1、系统 Rust GNU 1.100.1。PowerShell 可将 $HOME/.cargo/bin 加入 PATH，pnpm.cmd tauri dev 启动。Playwright 共用 localhost:1420，避免并行开多套 runner。共用 node_modules junction 的 worktree 用 node_modules/.bin 下的工具，避免重复安装。
- 新版 .tools/PixelStudio-Ink-86236a3/pixel-studio.exe 与 release 哈希一致，附 WebView2Loader.dll。原 .tools/PixelStudio-Windows 的 EXE 正在使用，保留旧版，未关闭进程。备份在 .tools/PixelStudio-annotations-c72c2f9。

## 已交付与决策

- B 自由画笔、J 荧光笔、A 基础标注，单击成点，松手独立成层并继续绘制，Esc 取消本笔，V 返回选择。每笔可改颜色、线宽、位置、旋转和透明度。
- src/model.ts 中 Layer.ink 为中心线归一化点列，src/ink.ts 负责局部布局与单次描边，src/render.ts 供预览和导出。src/core/store.ts 保持连续绘制和逐笔历史。src/canvas/annotation.ts 及 inkGesture.ts 接入指针与合并事件。src/ui/AnnotationPanel.tsx 和 navigation.tsx 提供面板与入口。详见 [DECISIONS](DECISIONS.md)。
- inkcanvas、inkui 分别用独立 worktree，inkqa 负责 5 条独立端到端测试，inkreview 只读发现极限缩放固定端偏移。主智能体完成核心、集成、锚点修复和第 6 条交互回归。均已合入 main。

## 验证与限制

- 类型、lint、Vitest 67/67、Edge 61/61、前端构建、Rust 1/1、Tauri 无安装包构建及 WebView2 4K 实测通过。完整证据见 [TESTING](TESTING.md)。
- 4K 万点笔迹默认画布探针通过，强制读取优化画布与导出比较时抗锯齿差异超过探针阈值。尚未验证触控笔、跨屏 DPI、长时间内存压力、安装包及远程 CI。工具切换会恢复该类型默认样式。命中按包围盒，重叠时可从图层面板选择。

## 下一步

先定义数字序号图层的可编辑编号、连续编号、删除及撤销后的编号规则和圆形底色、文字对比度。建议单击放置，验证多位数居中、缩放平移后坐标、复制与撤销重做、导出像素及既有画笔回归。按 AGENTS 分工并独立审查，结束更新本文件和 PROGRESS 后提交。后续为取色器、图片调整、装饰和拼图。
