**当前阶段：Phase 2 开发中，尚未验收。接手请先读 [CHECKPOINT.md](CHECKPOINT.md)。以下是 Phase 1 的历史记录。**

# Pixel Studio 0.1.0 交付记录

Phase 0 完成。Phase 1 功能已集成，主要验收通过，原生手工复核项见 [TESTING](TESTING.md)。启动与本机构建位置见 [README](../README.md)。初始 D:\PixelStudio 为空，无 Git 历史或 GitHub URL。现已将 origin 指向 [chenxi0659/Pixel-Studio](https://github.com/chenxi0659/Pixel-Studio)，主分支为 main，按模块提交。未发布 GitHub Release。

## 实现范围

- 简体中文桌面布局、系统标题栏、菜单、帮助、深浅与系统主题、可折叠和拖宽面板、状态栏。无图时显示导入入口。
- 透明画板与无限工作区分离，预设和自定义尺寸，滚轮锚点、空格/手形平移、适应与原比例。导入 PNG/JPEG/WebP/BMP、批量选择和拖放，非破坏性移动、缩放、旋转、位置与宽高精确输入、不透明度、缩略图、选择同步、显隐、复制、删除和上下移。
- 80 步历史，原图复用，1× 离屏 PNG，桌面原生保存对话框与退出确认。尺寸单边 1–8192 整数、面积最多 33554432 像素。原文件单张 64 MiB、单批 256 MiB，单素材 4800 万像素、含历史去重后共 1.28 亿像素。
- pnpm 冻结安装、严格类型检查、ESLint、前端构建、Windows GNU 调试及优化构建通过。Vitest 16、Playwright 6、Rust 1 项全过。实机验证 Windows 选择文件、导出和重新解码 4K PNG。

## 多智能体交付

运行环境上限为主智能体加三名并发子智能体。分批实际调用五名子智能体，沿用父模型，未单独改模型或推理强度。开发任务使用 .tools 下的三个独立 Git worktree，各分支经检查差异、模块测试后合入。集成测试仅写指定测试文件，审查员只读。

|负责人|交付与问题处理|
|---|---|
|主智能体 A、D 与集成|src/model.ts、core、assets、export、main.tsx、配置和文档。处理奇偶尺寸半像素混色、预解码内存检查、跨尺寸撤销适应、集成退出保护、测试模块热更新重复实例。执行发布版与便携副本验证|
|canvas / B|graphics 分支，src/canvas。Fabric 交互、矩阵、坐标测试，修复 Esc 使临时位置与导出失配问题|
|ui / C|interface 分支，src/ui。编辑器、主题、属性与图层，统一原生标志、存储不可用时降级|
|native / E|desktop 分支，src/native、src-tauri。项目本地 GNU 工具链、原生模块、关闭保护、测试。收窄拖入文件夹授权，移除前端通用写权限|
|qa / F|tests/editor.spec.ts 初始两条独立 UI 路径，验证控件、真实下载、历史、平移和拖放。主智能体追加三条回归|
|review / G|独立复现 Esc 和奇数尺寸原色丢失，发现撤销跨尺寸视口与关闭确认风险。前两项已有端到端回归，后两项有单元验证|

## 已知限制与下一步

尚无可编辑项目存储、恢复、裁剪、蒙版、分组、多选、剪贴板、滤镜、标注和多格式导出。当前载入静态图片，未专门处理动画帧。大批量素材与历史同时驻留会占用内存。前端主块超过 Vite 默认警告值。未实测其他操作系统、资源管理器真实拖放、跨屏切换和长期内存压力。原生关闭确认实际按钮仍需手工复核。

首次构建时本机缺少系统 Rust 和 MSVC，使用 .tools 下便携 Rust、系统 MinGW 与 WebView2。临时下载副本保留在 Git 忽略目录。未生成安装包。下一阶段按 [路线](ROADMAP.md) 先补原生回归，再开发裁剪与蒙版的局部坐标和像素测试。

## Windows 双工具链验证

[GitHub Actions 51598969892](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51598969892) 在 f85c1b9 完成。Windows x64 MSVC、Rust 1.100.1、Node 24。类型、Lint、Vitest 16、Rust 1、Edge 6、发布版构建、锁文件检查及 ci-smoke 专用版 WebView2 4K 切换全部通过。前两轮远程调试端口连接超时，改用条件编译的页面检查。测试进程退出时有 Chromium 窗口类注销 1412 日志，成功结果已在退出前读回。远程不发布产物，测试版会覆盖运行器上的普通 EXE，正式发布禁止启用 ci-smoke 或 --all-features。

本机已使用新装的系统 Rust 1.100.1 GNU 和 MinGW 通过 cargo test --locked、Tauri 发布构建和普通 EXE 的 WebView2 4K 检查。无需加载便携环境。QA 子智能体检查测试可移植性，review 子智能体复核配置与测试入口隔离，主智能体实现工作流并负责运行、排错和验收。
