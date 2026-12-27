# Pixel Studio 接手检查点 · 2026-12-28

**Phase 3 图片调整第三批已完成。** 锐化与整图模糊可用。下一批推进图片装饰，再做自动拼图。当前仅导出 1× PNG，项目保存属 Phase 4。

## 恢复现场

- Windows 本机 D:/PixelStudio，main，开工干净，基线 4d3dfcd，代码与测试截至 4749d39。随后为本轮文档提交，仅本地提交。远端跟踪基线 6d61588。旧记录见 git show 4d3dfcd:docs/CHECKPOINT.md。
- 先核对 git status -sb 与 git log -1 --oneline，再读 [协作规范](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 与 [产品](PRODUCT.md) §5.7。
- Node 24、pnpm.cmd 12.16.1、Rust GNU 1.100.1。PowerShell PATH 加入 $HOME/.cargo/bin。Playwright 共用 localhost:1420。开发版 .tools/PixelStudio-Detail-4749d39/pixel-studio.exe 同目录附 WebView2Loader.dll。

## 已交付与独立验证

- 「调整」内锐化 0..100%，整图模糊 0..20 原图像素，沿用预览事务、数值输入、撤销、重置及旧快照缺省逻辑。src/privacy.ts 和 src/detailFilter.ts 先调色，预绘纯色遮挡，再锐化、模糊并完成打码。导出、取色、画布共用。
- 四个并发槽含主线。detailrender 与 toneui 在独立工作树负责渲染、界面。toneqa 仅在主线写独立 Edge 用例，tonereview 只读审查。发现锐化使半透明边缘变亮，以及纯色笔刷的抗锯齿残余像素被扩散。已修复并复验。锐化在 Alpha 变化的邻域保留源像素，纯色笔刷渲染增加 1 原图像素余量。
- 类型、lint、Vitest 95/95、Edge 92/92、前端构建、Rust 1/1、Tauri 无安装包构建和 4K WebView2 冒烟通过。4K 源图独立探针首次约 81 ms，后续约 14–16 ms。保留 Vite 分块警告。未测多张超大图长时间拖动、触控、安装包及远端 CI。见 [测试](TESTING.md)。

## 下一步与验收

按 PRODUCT §5.7 完成圆角、描边、阴影、外边距、填充和简单渐变。先定义图片专属装饰的数据、默认值、投影尺寸和变换规则。共享 drawLayer 渲染，保持图片含裁剪、蒙版、打码和透明度的合成顺序。验证短窗交互、轮廓像素、画板边缘裁切、PNG 和取色一致、撤销重置、重复副本。完成后检查点提交，再进入自动拼图。
