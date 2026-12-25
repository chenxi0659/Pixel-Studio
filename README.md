# Pixel Studio

Windows 优先的离线桌面图片编辑器。当前版本 0.1.0 已完成 Phase 2 核心编辑，并在 Phase 3 开发版加入单图打码、可编辑文字和基础标注图层：在无限工作区摆放多张图片，裁剪、形状蒙版、多选与组合、对齐分布、吸附、图层排序/锁定/显隐、剪贴板和快捷键，并以透明画板的真实像素尺寸导出 1× PNG。Phase 3 仍在进行；**当前不保存可编辑项目，关闭窗口会丢失图层与历史。**

## Phase 3 开发版

### 箭头与基础标注

按 **A** 或点左侧「标注」，在右侧选箭头、直线、矩形或椭圆，拖动绘制。按住 Shift 可沿 45° 的倍数画线，或画正方形、正圆。拖动时按 Esc 取消这一笔，空闲时按 Esc 退出。松手后自动选中新图层，可编辑颜色、线宽、位置、角度和不透明度。矩形和椭圆可填色，箭头与直线可拖动两端改长度。按 A 继续绘制。

### 单图打码

选中一张可见且未锁定的图片，按 R 进入打码，用矩形或画笔添加纯色遮挡、马赛克或模糊。可在右侧列表选中区域调整参数或删除，每笔均可撤销。点「完成」返回编辑。开发版构建输出位于 `src-tauri/target/release/pixel-studio.exe`。

敏感信息请使用纯色矩形并留出余量。模糊和马赛克仅供视觉处理。编辑器保留原图，打码仅作用于当前图层，仍受图层透明度和蒙版影响。分享前检查导出的 PNG 及其他图层。

### 可编辑文字

按 T 或工具栏「添加文字 (T)」在画布中心插入文字图层并自动全选。右侧文字属性可设置文字内容、字体、字号、颜色、加粗/斜体/下划线、左/中/右对齐、行间距，以及可选的背景、描边和阴影；背景、描边和阴影需勾选启用后再设置颜色与参数。双击画布上的文字可再次编辑；拖拽移动，角点缩放会同步调整字号，复制、排序、锁定、隐藏与组合沿用图层规则。成组文字双击编辑时，右侧位置、旋转、不透明度只改当前成员，方向键、复制、删除、排序、对齐与画布拖动仍作用于整组（右侧有提示）。文字层不参与裁剪和打码。预览与 1× PNG 共用同一文字绘制，阴影与描边也能正确导出。

## 快速开始

本机保留的最新 Phase 3 开发版可双击 `.tools/PixelStudio-Windows/pixel-studio.exe`。移动时请连同同目录的 WebView2Loader.dll 一起复制。该本机构建不进入 Git。

从源码开发需要 Node.js 24、pnpm 12.16.1、Rust 稳定版、Windows WebView2 和匹配的 C++ 链接工具链。常规 Windows 开发建议使用 MSVC、Windows SDK 和 Rust MSVC 目标。本机已使用系统 Rust GNU 1.100.1 和 MinGW 验证，另有 [Windows MSVC 自动验证](https://github.com/chenxi0659/Pixel-Studio/actions/workflows/windows.yml)。开发 PowerShell 可直接运行下列命令。

```powershell
# 在仓库根目录执行，系统已安装 Rust 时优先使用系统工具链
if (!(Get-Command cargo -ErrorAction SilentlyContinue) -and (Test-Path ./.tools/env.ps1)) { . ./.tools/env.ps1 }
pnpm install --frozen-lockfile
pnpm tauri dev
```

新克隆没有 .tools，请预先安装系统工具链。单独运行 `pnpm dev` 可在浏览器预览，请勿和 tauri dev 同时占用 localhost:1420。构建桌面程序使用 `pnpm tauri build --no-bundle`，默认输出在 src-tauri/target/release，加载本机便携环境脚本后改为 .tools/target/release。尚未制作安装包或签名。

## 使用

1. 在右侧选择 4K 等预设，或输入宽高并按 Enter。选中图层时点击“画布属性”返回。
2. 拖入图片或按 Ctrl+I，多张导入记作一步。滚轮以指针为中心缩放，空格拖动平移，0 适应窗口，1 恢复 100%。
3. 拖动图片、角点、边点或顶部旋转柄，在属性区输入中心点、尺寸、角度和不透明度。图层列表支持显隐、锁定、拖动排序、复制和删除。按住 Ctrl 点击图层切换多选，Shift 点击连续选择；Ctrl+G 组合、Ctrl+Shift+G 解组，多选后可对齐或等间距分布。
4. 按 C 或工具栏“裁剪”进入裁剪，拖出裁剪框（按住 Shift 拖动可重画），可选固定比例，Enter 应用、Esc 取消；“恢复原图框”可撤销裁剪。
5. 选中图层后在“形状蒙版”中选择矩形、圆角矩形、圆形、椭圆、心形、三角形、五边形、六边形、星形或菱形；调整蒙版旋转、内部缩放和平移，Ctrl+Alt 拖动可单独移动蒙版内的图片，“移除蒙版并重置内容”可恢复整张原图。
6. 按 T 或工具栏“添加文字 (T)”插入文字图层并自动聚焦属性。右侧可改文字内容、字体、字号、颜色、加粗/斜体/下划线、对齐、行间距及背景/描边/阴影（勾选后启用对应颜色和参数）。双击画布文字再次编辑；拖拽移动，角点缩放会同步调整字号。文字层同样可复制、排序、锁定、隐藏与组合，但不参与裁剪和打码。成组时可双击进入单成员编辑，面板会说明对象级字段与整组命令的区别。
7. “智能吸附”默认开启，拖动时吸附画板和其他图层的边、中心线，粉色参考线显示结果；按住 Alt 可临时绕过。Ctrl+C/X/V 处理图层剪贴板（有外部图片时优先粘贴图片），Ctrl+Z/Y 撤销重做，? 查看完整快捷键。
8. Ctrl+E 导出 PNG。棋盘格表示透明，只有画板内可见内容会写入文件。导出图片不会保存项目。

## 技术与文档

Tauri 2、Rust、React 19、严格 TypeScript、Vite 8、Tailwind CSS 4、Radix 与 CVA 组合的 shadcn/ui 风格本地组件、Lucide、Zustand 5、Fabric 7、Canvas 2D、Vitest、Playwright。依赖锁定在 pnpm-lock.yaml 与 src-tauri/Cargo.lock。

[产品需求](docs/PRODUCT.md) · [架构](docs/ARCHITECTURE.md) · [设计决策](docs/DECISIONS.md) · [路线](docs/ROADMAP.md) · [进度](docs/PROGRESS.md) · [测试](docs/TESTING.md) · [最新检查点](docs/CHECKPOINT.md) · [协作规范](AGENTS.md)
