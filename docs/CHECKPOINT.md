# Pixel Studio 接手检查点 · 2026-12-27

**Phase 3 图片调整第二批已完成。** 增加曝光、色温与黑白。下一小阶段是锐化和模糊。当前仅导出 1× PNG，关闭窗口前请导出需要保留的图片，项目保存属 Phase 4。

## 恢复现场

- Windows 本机 D:/PixelStudio，main。开工工作区干净，基线 2c1560b。代码和测试截止 abf2d48，随后提交本次文档。仅本地提交，远端跟踪基线 6d61588。提交后无待提交开发改动。旧记录见 git show 2c1560b:docs/CHECKPOINT.md。
- 新会话先核对 git status -sb 和 git log -1 --oneline，再读 [协作规范](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品](PRODUCT.md) §5.7。
- Node 24、pnpm.cmd 12.16.1、Rust GNU 1.100.1。PowerShell 将 $HOME/.cargo/bin 加入 PATH。Playwright 共用 localhost:1420。Windows 本地开发版 .tools/PixelStudio-Color-abf2d48/pixel-studio.exe 同目录附 WebView2Loader.dll，哈希与本次 release 一致。此前版本保留。

## 已交付

- 调整面板提供曝光（输入 100 等于 +1 EV）、色温（负冷正暖）和黑白开关。沿用滑块实时预览、手势一步撤销、取消和重置。关闭黑白恢复当前彩色参数。
- src/model.ts、src/adjustments.ts、src/core/store.ts 扩展公共合同和历史，兼容字段缺失。src/privacy.ts 按曝光、亮度、对比度、饱和度、色温、黑白顺序处理，再应用打码。src/colorTemperature.ts 用页面内 SVG 通道矩阵避免 CPU 整图回读。预览、取色和 PNG 共用该路径。
- 四个并发槽含主线。color_render 在独立工作树实现和验证渲染，toneui 在独立工作树实现面板，toneqa 仅在主线写独立 Edge 套件，tonereview 读代码独立审查。主线负责合同、历史、集成和 WebView2 冒烟。两个开发分支已合入。

## 验证与限制

- 类型检查、ESLint、Vitest 93/93、Edge 全量 88/88、前端构建、Rust 1/1、Tauri 无安装包构建和 Windows 4K 画板像素冒烟均通过。独立审查未发现阻断问题。详见 [测试](TESTING.md)。
- 构建仍提示主 JS 分块超过 500 kB。尚未测完整编辑器的超大图持续滑动帧率、触控、真实跨屏 DPI、安装包和远程 CI。

## 下一步与验收

设计锐化和模糊的数值范围、顺序、原图边缘与透明像素策略，复用图片调整与历史。明确整图模糊与局部打码模糊的参数边界，保持先调图再打码。验证中性像素一致、半透明边缘、变换与蒙版、同源副本、原尺寸 PNG 与取色，以及大图连续拖动和缓存释放。分别测首次处理与稳定更新。完成后独立审查、回归和交接，再做图片装饰和自动拼图。
