# Pixel Studio 接手检查点 · 2026-12-25 深夜

**Phase 3 画板取色器已完成本地验收。下一小阶段建议按 PRODUCT §5.7 实现亮度、对比度和饱和度。** 已有单图打码、文字、基础标注、画笔、荧光笔和序号标记。仍仅支持 1× PNG，关闭前注意编辑项目无法保存。

## 恢复现场

- Windows 本机 D:\PixelStudio，main。开工时工作区干净，基线 5a914a1。代码和测试最终提交 702cc76，随后为本次文档提交。仅本地提交，尚未推送。远端跟踪基线 6d61588，注意保留未推送的所有小阶段。旧检查点见 git show 5a914a1:docs/CHECKPOINT.md。
- 运行 git status -sb 和 git log -12 --oneline 核对。阅读 [AGENTS](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品 §5.7 轻量图片美化](PRODUCT.md)。不要覆盖本地修改。
- Node 24、pnpm.cmd 12.16.1、系统 Rust GNU 1.100.1。PowerShell 可将 $HOME/.cargo/bin 加入 PATH，pnpm.cmd tauri dev 启动。Playwright 共用 localhost:1420，避免并行开多套 runner。共用 node_modules junction 的 worktree 用 node_modules/.bin 下的工具，避免重复安装。
- 新版 .tools/PixelStudio-Picker-702cc76/pixel-studio.exe 与 release 哈希一致，同目录附 WebView2Loader.dll。未覆盖早先版本。

## 已交付与关键文件

- I 取色，移动看实时值，单击或拖动松手固定已取颜色。面板可选中 HEX 后 Ctrl+C。Esc 或 V 退出并保留选中层。应用到文字、标注、笔迹或序号只改 RGB，保留原不透明度。矩形/椭圆可改填充。也可设置后续标注或序号默认色。完全透明禁止应用。
- src/composite.ts 统一绘制画板，src/export/png.ts 和 src/sampler.ts 共用。src/core/picker.ts 管理临时读数及颜色应用，src/core/store.ts 和 keys.ts 控制生命周期。src/canvas/picker.ts 负责指针、帧合并及释放，src/ui/PickerPanel.tsx 显示读数和操作。详见 [DECISIONS](DECISIONS.md)。
- pickcanvas、pickui 分别使用独立 worktree，pickqa 编写 6 条独立 Edge 测试，pickreview 只读审查。主智能体修复分数 DPR 坐标取整和隐藏选框下误删与移动风险，整合并补测。分支均已合入，勿重复合并。

## 验证与限制

- 类型检查、lint、Vitest 81/81、Edge 端到端 76/76、前端构建、Rust 1/1、Tauri 无安装包构建及 Windows 原生 4K 取色、应用、撤销通过。详见 [TESTING](TESTING.md)。
- 采样为画板内合成像素。首次读取需要完整合成，最大画板单张 RGBA 缓冲约 128 MiB。未测试极限内存压力、真实跨屏 DPI、触控、远程 CI 和安装包。主 JS 有体积分块提示。

## 下一步与验收

先确认图片专属的非破坏性调整合同和渲染顺序。原始素材保持不变，默认零调整保持像素一致。验证亮度、对比度、饱和度的数值输入、滑块实时预览、每次拖动一步历史与重置。特别检查调整与纯色遮挡、裁剪、蒙版、取色及 PNG 导出的一致性。按 AGENTS 并行开发、独立审查、完整回归，结束时更新检查点和进度。之后再做曝光、色温、锐化、模糊、黑白、装饰和自动拼图。
