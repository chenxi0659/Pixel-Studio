# Pixel Studio 接手检查点 · 2026-12-25 下午

**Phase 3 基础标注已完成本地验收。建议接下来实现自由画笔与荧光笔。** 单图打码、可编辑文字已在此前完成。仍仅导出 1× PNG，项目存储留给 Phase 4。

## 恢复现场

- Windows 本机 D:\PixelStudio，main。开始时工作区干净，基线 6d61588。功能最终提交 59febcd，测试修复 ef6e4d3，随后为本次文档提交。本轮仅本地提交，未推送或触发远程 CI。提交后无待合入源码。上一版文字交接见 git show 6d61588:docs/CHECKPOINT.md。
- 运行 git status -sb 和 git log -10 --oneline 核对实际现场。阅读 [AGENTS](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品 §5.8](PRODUCT.md)。保护本地未推送进度。
- Node 24、pnpm.cmd 12.16.1、系统 Rust GNU 1.100.1。PowerShell 可在 PATH 前加 $HOME/.cargo/bin。pnpm.cmd tauri dev 启动。Playwright 共用 localhost:1420，避免同时启动多套 runner。独立 worktree 如共享 node_modules junction，直接调用 node_modules/.bin 下工具，避免 pnpm 在不同目录反复安装。
- .tools/PixelStudio-Windows/pixel-studio.exe 已更新，哈希与 release 一致。此前的文字版已备份至 .tools/PixelStudio-text-1289c31。便携版须带同目录 WebView2Loader.dll。

## 已交付与关键决策

- A 开启，在属性区选箭头、直线、矩形或椭圆。Shift 限制角度或长宽比。Esc 取消当前笔，再按退出。完成后自动选中，支持再次编辑、图层管理、成组、复制和历史。
- src/model.ts 的 Layer.annotation 与素材、文字互斥使用。src/annotation.ts 将两点变为图层几何并实现局部绘制。src/render.ts 由预览与 PNG 共用。src/core/store.ts 管理工具默认样式和历史，图片专属命令检查 assetId。
- src/canvas/annotation.ts 管理指针捕获、预览、取消与清理。只在松手时提交。直线与箭头用本地横轴、长度及旋转角描述，线宽固定，命中高度自动计算。src/ui/AnnotationPanel.tsx 区分绘制和选中编辑。细节见 [DECISIONS](DECISIONS.md)。
- markcanvas 和 markui 在独立 worktree 编码，markqa 独立写 5 项 e2e，markreview 只读复现重名与角点位移。主智能体集成、修复并新增端点交互测试。已合入 main，勿重复合并。

## 验证与限制

- 类型、lint、Vitest 58/58、Edge 55/55、前端构建、Rust 1/1、Tauri 无安装包构建和 WebView2 4K 验证通过。热更新后测试误读空 store 已修复，详见 [TESTING](TESTING.md)。
- 空心图形按包围盒命中，选取下层可用图层面板。单选线条仅允许两端改长和旋转，组缩放后仍保持项目线宽。尚未验证触控、跨屏 DPI、远程 MSVC 和安装包。主 JS 超过 500 kB，未做大批图层压力测试。

## 下一步

先确定独立笔迹图层的局部点列、粗细、颜色和透明度合同，区分画板笔迹与附着原图的打码笔迹。复用选择、历史与共享绘制。按 AGENTS 分工并独立审查。建议验证单击点、连续笔划、取消、每笔一次撤销、荧光笔自交透明度、缩放后导出像素和既有标注回归。完成后更新本文件与 PROGRESS 并提交。其后还有数字序号、取色器、图片调整、装饰和拼图。
