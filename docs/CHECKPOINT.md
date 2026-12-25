# Pixel Studio 接手检查点 · 2026-12-25

**Phase 3 首批单图打码已完成本地验收。下一小阶段建议先做可编辑文字图层，尚未开始。** Phase 2 已验收，旧检查点中的失败项已解决。

## 恢复现场

在 Windows 本机 `D:\PixelStudio` 的 `main` 继续。记录前最新提交为 `66c6957`，工作区干净，Phase 3 尚未推送，远端跟踪基线为 `9960989`。本检查点为后续文档提交。仅克隆远端可能缺少本地代码。

1. 运行 `git status -sb`、`git log -5 --oneline` 和 `git branch --contains 66c6957`，核对本地进度，保留已有改动。
2. 阅读 [协作规则](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品需求](PRODUCT.md) 的文字与标注部分。继续采用真实子智能体分工与独立审查。
3. 使用 Node 24、pnpm 12.16.1 和系统 Rust GNU 1.100.1。运行 `pnpm tauri dev`，或启动 `src-tauri/target/release/pixel-studio.exe`。本地 `.tools/PixelStudio-Windows` 仍是 Phase 2。

## 当前实现

- 单选可见未锁图片，按 R 启动矩形或自由笔打码，支持纯色、马赛克、模糊、区域修改与删除。一次手势一步历史。
- `src/model.ts` 定义合同，`src/core/privacy.ts` 管理区域，`src/canvas/privacy.ts` 负责逆变换，`src/ui/PrivacyPanel.tsx` 提供控件。原图归一化坐标跟随翻转、裁剪和蒙版。
- `src/privacy.ts` 供预览、裁剪和 PNG 共用。滤镜处理前后各绘制一次纯色遮挡，避免邻近采样泄露。审查发现的透明图片轮廓残留已通过替换合成和模糊边缘扩展修复，见 `1a0bf21`。原图仍在内存中，遮挡只作用于当前图层。敏感内容使用纯色矩形并检查最终 PNG。

## 验证与风险

本地 pnpm typecheck、lint、test（41/41）、e2e（Edge 30/30）、build 通过。Rust 测试 1/1，Tauri 无安装包构建与 WebView2 启动、4K 切换通过。像素回归见 `tests/privacy.spec.ts` 和 `tests/opaque.spec.ts`。完整命令见 [测试记录](TESTING.md)。

尚未验证本批远程 MSVC、安装包和多张大图的内存压力。Vite 有分块超过 500 kB 的警告。当前只导出 1× PNG，关闭应用会丢失可编辑状态。

## 下一步

先检查 `src/model.ts` 中 Layer 的图片依赖及 `src/render.ts`、素材回收、历史和导出对图层的假设。先定文字图层合同和文件归属，再并行开发。建议首批验收覆盖中文输入法、再次编辑、移动、撤销重做、预览与 PNG 一致，以及既有图片裁剪和打码回归。文字之后再做箭头与标注、图片调整、装饰和自动拼图。每个小阶段结束更新本文件并提交。
