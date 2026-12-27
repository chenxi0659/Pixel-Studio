# Pixel Studio 接手检查点 · 2026-12-28

**Phase 3 图片装饰已完成。** 下一批为自动拼图。当前仅导出 1× PNG，项目保存属 Phase 4。

## 恢复现场

- Windows 本机 D:/PixelStudio，main。开工工作区干净，基线 30c2db5，代码和测试截至 bb55af8。随后为本轮文档提交，仅本地提交。远端跟踪基线 6d61588。旧记录见 git show 30c2db5:docs/CHECKPOINT.md。
- 先核对 git status -sb 和 git log -1 --oneline，再读 [协作规范](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品](PRODUCT.md) §5.5。
- Node 24、pnpm.cmd 12.16.1、Rust GNU 1.100.1。PowerShell PATH 加入 $HOME/.cargo/bin。Playwright 共用 localhost:1420。开发版 .tools/PixelStudio-Decor-bb55af8/pixel-studio.exe 同目录附 WebView2Loader.dll。

## 已交付

- 单张图片装饰支持圆角、描边、外边距、纯色与渐变背景、框外阴影、一次撤销和重置。外边距延出选择框，已有裁剪、形状蒙版、图片调整及打码仍生效。组合像素应用一次图层不透明度。
- src/decoration.ts 定义参数及默认值，src/core/store.ts 管理交互事务，src/render.ts 和 src/decorationRender.ts 服务编辑、取色和 PNG。NumericSlider 共用拖动和取消。原生色盘确认后提交，HEX 可精确输入。
- 四个并发槽含主线。detailrender、toneui 分别在独立工作树实现渲染与界面，toneqa 在主线仅写独立 Edge 验收，tonereview 只读审查。主线完成数据合同、历史、原生冒烟及集成。分支代码已经合入。

## 验证与限制

- 类型、lint、Vitest 102/102、Edge 95/95、前端构建、Rust 1/1、Tauri 无安装包构建和 WebView2 冒烟通过。独立边缘审查未发现阻断。见 [测试](TESTING.md)。
- 4K 阴影探针稳定约 65–70 ms，包含一次同步像素读取。主 JS 仍有体积警告，未验证真实触控、系统色盘、超大画板多层长期帧率、安装包及远程 CI。

## 下一步与验收

实现 §5.5 横向、纵向、网格、九宫格的选图与布局。保留各图层原图引用、锁定状态、裁剪、旋转、选中和历史，明确间距/留白像素与适配画板开关。可统一套用首张图圆角、描边和阴影。采用确定性的图层顺序，检查尺寸上限、不同宽高比、厚装饰及异常选择。验收一次应用、一次撤销、可独立编辑、输出画板和 PNG 像素。完成后再进入 Phase 4。
