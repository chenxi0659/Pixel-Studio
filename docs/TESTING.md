# 验收方法

在项目根目录运行，便携 Rust 环境先按 README 加载。端到端测试默认使用 Microsoft Edge，其他机器可安装 Playwright Chromium 并在 PowerShell 设置 `$env:PW_CHANNEL='chromium'`。测试会在需要时启动 localhost:1420。

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm e2e
pnpm build
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm tauri build --no-bundle
```

## 本轮结果

|检查|实测与标准|
|---|---|
|类型、Lint、前端与桌面构建|通过。Vite 报主 JS 块 685.24 kB，gzip 217.22 kB，超出默认提示阈值|
|Vitest|16/16。坐标正反变换、锚点、旋转及非等比、历史事务/上限/分支、画布限制、视口、模拟原生服务边界|
|Rust|1/1。PNG 目标扩展名校验，含中文路径和双扩展名|
|tests/editor.spec.ts|5/5。真实浏览器文件选择事件、多分辨率导入、图层与属性、移动旋转缩放后三次撤销重做、下载 4K 并计数非透明像素、DOM DataTransfer 拖放、空格平移、输入焦点、快捷键、3×1 原色、Esc 取消拖动、JPEG/WebP/BMP 与非法文件|
|tests/png.spec.ts|1/1。DPR 1.5，25%、100%、200% 加不同平移下将同一文档导出并解码，3840×2160 RGBA 摘要相同。验证部分裁切、全画外、透明度、变换与 317×193 画板，导出不改状态|
|独立画布验证|Edge DPR 1 与 1.5 下实际鼠标拖动、角点缩放到 500×250、旋转 90°、滚轮、平移、撤销及再次命中。最小窗口 920×620 无横向溢出|
|Windows 原生验证|以独立 WebView2 配置启动调试程序，验证监听注册与非法 PNG IPC 拒绝。启动优化构建及仅含 exe 与 DLL 的副本，通过 Windows 打开对话框读入 512×512 图标，选择 4K，系统保存对话框写出 PNG。解码确认 3840×2160，角落 alpha=0，中心 alpha=255。原生冒烟使用本机临时自动化，未加入跨平台测试集|

## 待手工复核

1. 从资源管理器拖入多张中文文件名图片，检查顺序、缩略图、原始尺寸及出错提示。当前自动化覆盖浏览器拖放和原生监听注册，尚未执行真实资源管理器拖放。
2. 在两个不同显示比例的屏幕之间移动原生窗口，确认指针锚点、旋转柄与属性位置一致。检查浅色与跟随系统。
3. 在有编辑记录时关闭窗口，分别选继续编辑和退出，检查防重复弹窗。当前覆盖模拟确认逻辑和原生监听注册。测试取消保存、只读路径和文件锁冲突。
4. 接近 8K、累计 1.28 亿输入像素或大量图层时，记录峰值内存、导入和导出时间、重置后资源释放。当前仅做边界检查，尚无持续压力测试数据。

## GitHub Actions 远程验证

[Windows verification](https://github.com/chenxi0659/Pixel-Studio/actions/workflows/windows.yml) 在 main 有代码变更时自动运行，也可从 Actions 页手动执行。仅修改 Markdown 或 docs 不触发。工作流只读仓库，不发布 Release 或上传安装包。

运行器使用 Node 24、pnpm 12.16.1、稳定版 Windows x64 MSVC Rust。冻结安装后执行类型检查、Lint、Vitest、Rust 测试和 Tauri 优化构建，再核对锁文件未变化，在 Edge 中测试编辑与实际导出像素。工作流检查 WebView2 运行时，缺失时通过 Chocolatey 安装。最后额外构建启用 ci-smoke 特性的 EXE，WebView2 页面完成加载后执行 scripts/webview-check.js，检查 Fabric 画布、点击 4K 预设，读取宽高输入框。必须收到 3840x2160 且进程返回成功。此特性仅供隔离的 CI 构建，测试完成会自动退出。远程验证不依赖本机 .tools 目录。文件对话框与资源管理器拖放仍需单独验证。

本机可用以下命令独立验证普通发布版。它通过临时 WebView2 配置和本地调试端口操作真实窗口。前两轮 GitHub 运行器无法连接该端口，因此远程测试使用上述应用内检查。将参数替换为实际路径。

```powershell
node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe
```
