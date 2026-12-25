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

## Phase 2 本轮结果（2026-12-24）

|检查|实测与标准|
|---|---|
|类型、Lint|通过。`pnpm typecheck`、`pnpm lint` 无报错。|
|前端构建|通过。`pnpm build` 生成 `index-BZHIMvxy.js` 716.32 kB（gzip 227.71 kB）、`index-Cdnas6Fb.css` 19.12 kB（gzip 5.38 kB）；主 JS 仍超过 Vite 的 500 kB 提示阈值。|
|Vitest|35/35（6 文件）。坐标正反变换、锚点、旋转/非等比、历史事务/上限/分支、画布限制、视口、裁剪、蒙版、剪贴板与原生服务边界。|
|Rust|1/1。PNG 目标扩展名校验，含中文路径和双扩展名。|
|tests/editor.spec.ts|5/5。真实浏览器文件选择、多分辨率导入、图层属性、移动/旋转/缩放后三次撤销重做、下载 4K 并计数非透明像素、DOM DataTransfer 拖放、空格平移、输入焦点、快捷键、3×1 原色、Esc 取消拖动、JPEG/WebP/BMP 与非法文件。|
|tests/phase2.spec.ts|9/9。圆/矩形蒙版与旋转裁剪的导出像素、翻转指针裁剪、蒙版内容拖动与移除、吸附/Alt/排序撤销、导入后 keyboard-1 竞态、Ctrl+Alt 多选穿透、导出 busy 时编辑器 inert、busy 时编辑菜单 portal 项禁用。|
|tests/phase2-independent.spec.ts|9/9，独立 QA 编写（见 [PROGRESS](PROGRESS.md)）。旋转 4:3 裁剪与缩放后指针裁剪、菱形/椭圆蒙版与内移、组/锁定、混合显隐、吸附/排序、合成剪贴板、导入后 keyboard-1。|
|tests/png.spec.ts|1/1。DPR 1.5，25%/100%/200% 加不同平移导出并解码，3840×2160 RGBA 摘要相同；部分裁切、全画外、透明、变换与 317×193 画板，导出不改状态。|
|Playwright 合计|24/24（`pnpm e2e`，31.6 s，1 worker）。|
|Windows 原生冒烟|`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 退出 0，输出 “WebView2 loaded the editor and switched to 3840x2160”。未对 `.tools/PixelStudio-Windows` 副本另跑。|
|Windows 构建与交付|`pnpm tauri build --no-bundle` 成功（包含 portal busy 修复的最终源码），exe 22,885,663 字节（已同步 `.tools/PixelStudio-Windows/pixel-studio.exe`）；`WebView2Loader.dll` 160,880 字节。SHA-256 见下。|
|GitHub Actions|[Windows verification 51608340977](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51608340977) 在 af380dd 全部成功（2026-12-24，约 9 分 42 秒）：typecheck、lint、Vitest、Rust tests、Windows 构建、锁文件检查、Edge e2e、ci-smoke WebView2 4K 检查。|

三项曾失败的 e2e 根因是 `actions.busy` 旧闭包在导入结束的瞬间吞掉快捷键 `1`，后续像素断言按 47.1% 缩放计算。修复为 `busyRef` 实时 getter，并在 `.operation` 移除的同一 MutationObserver 回调中同步按 `1` 做回归；QA 在修复前副本复现 47.1%，修复后为 100%。详见 [PROGRESS](PROGRESS.md)。

回归保真度说明：busy 导出的 e2e 锚定 `.ps-shell` 的 `inert` 属性；`.operation` 全屏遮罩和 `keys.ts` 的 busy 门控在修复前就会挡住真实指针/键盘，所以不能只靠 in-flight 点击或按键判别回归。后续新增的 portal 菜单禁用测试在修复前会实际失败（菜单可点撤销并改变 layers）。

### Phase 2 独立 QA 与代码审查

- `qa`（task-1）独立完成 `tests/phase2-independent.spec.ts` 9 条端到端，并指出原 keyboard-1 回归在修复前也会通过，改用同一 MutationObserver 回调同步派发 keydown 的方案。它先用独立测试验证 pixels、alpha、undo/redo 与组/蒙版行为，再交付；未修改 `src`。剪贴板测试只用合成 ClipboardEvent/DataTransfer。
- `review`（task-2）独立阅读 Phase 2 diff、核心数学与 UI 路径并运行 Playwright 探针；结论无 blocker、无 major。复现并报告 F1（Ctrl+Alt 在无蒙版图层上吞 Ctrl 多选）与 F2（busy 期间编辑入口仍可撤销/编辑，导出会读撤销后的状态）。主智能体修复后，review 在 task-3 独立复验：F1 已关闭（修复前副本在 Ctrl+Alt 无蒙版点击用例期望选中 0 实测 1）；F2 的 shell 路径生效，但发现 Radix 编辑菜单 portal 在 inert 子树外仍可撤销。主智能体已给四个编辑菜单项及帮助项加 busy 禁用，并新增 portal+drop e2e。review 同时更正 F2 测试保真度：`.operation` 全屏遮罩与键盘门控原本就会拦住真实指针/键盘，修复前唯一失败是 `inert` 属性断言（基于 DOM click 的“真实鼠标可撤销”表述已撤回）。
- 已接受的 nit：指针拖拽可把图层压到极小（0.024×0.012）而无最小可交互尺寸；内部剪贴板快照跨 reset 保留旧图层；Field 非法输入静默恢复；方向键 auto-repeat 每键一事务；busy 的 inert 切换会把焦点从按钮落到 body，任务结束后未恢复（辅助技术路径，未在真实 Tauri/读屏验证）。未在这些 nit 上改行为，留待后续阶段。

### Windows 交付副本哈希

- `.tools/PixelStudio-Windows/pixel-studio.exe`：22,885,663 字节（2026-12-24 22:53:23），SHA-256 `AA88A3C561082FBEFBB8E7705A2243B1FE06D57650894F8C4E538F2FFD21A67F`。
- `.tools/PixelStudio-Windows/WebView2Loader.dll`：160,880 字节，SHA-256 `86545B66CDB0603BC26B626FB9AD610CB6E71F28D468F5EA66DF23B03DDA96D5`。
- 上述哈希与 `src-tauri/target/release` 的同名文件一致；由刚通过原生冒烟的 release 产物复制。

---

## Phase 1 历史结果

|检查|实测与标准|
|---|---|
|类型、Lint、前端与桌面构建|通过。Vite 报主 JS 块 685.24 kB，gzip 217.22 kB，超出默认提示阈值|
|Vitest|16/16。坐标正反变换、锚点、旋转及非等比、历史事务/上限/分支、画布限制、视口、模拟原生服务边界|
|Rust|1/1。PNG 目标扩展名校验，含中文路径和双扩展名|
|tests/editor.spec.ts|5/5。真实浏览器文件选择事件、多分辨率导入、图层与属性、移动旋转缩放后三次撤销重做、下载 4K 并计数非透明像素、DOM DataTransfer 拖放、空格平移、输入焦点、快捷键、3×1 原色、Esc 取消拖动、JPEG/WebP/BMP 与非法文件|
|tests/png.spec.ts|1/1。DPR 1.5，25%、100%、200% 加不同平移下将同一文档导出并解码，3840×2160 RGBA 摘要相同。验证部分裁切、全画外、透明度、变换与 317×193 画板，导出不改状态|
|独立画布验证|Edge DPR 1 与 1.5 下实际鼠标拖动、角点缩放到 500×250、旋转 90°、滚轮、平移、撤销及再次命中。最小窗口 920×620 无横向溢出|
|Windows 原生验证|以独立 WebView2 配置启动调试程序，验证监听注册与非法 PNG IPC 拒绝。启动优化构建及仅含 exe 与 DLL 的副本，通过 Windows 打开对话框读入 512×512 图标，选择 4K，系统保存对话框写出 PNG。解码确认 3840×2160，角落 alpha=0，中心 alpha=255。原生冒烟使用本机临时自动化，未加入跨平台测试集|

## Phase 2 待手工复核与已知限制

1. 真实 Tauri 剪贴板读写、原生文件对话框与资源管理器拖入尚未手工复核。本轮自动化覆盖合成 ClipboardEvent/DataTransfer、浏览器文件选择与下载，以及 WebView2 载入和 4K 切换；未改动用户实际剪贴板。
2. 从资源管理器拖入多张中文文件名图片，检查顺序、缩略图、原始尺寸及出错提示。当前自动化覆盖浏览器拖放和原生监听注册，尚未执行真实资源管理器拖放。
3. 在两个不同显示比例的屏幕之间移动原生窗口，确认指针锚点、旋转柄与属性位置一致。检查浅色与跟随系统。
4. 在有编辑记录时关闭窗口，分别选继续编辑和退出，检查防重复弹窗。当前覆盖模拟确认逻辑和原生监听注册。测试取消保存、只读路径和文件锁冲突。
5. 接近 8K、累计 1.28 亿输入像素或大量图层时，记录峰值内存、导入和导出时间、重置后资源释放。当前仅做边界检查，尚无持续压力测试数据。
6. 未验证：组旋转/缩放的极端组合、旋转后的吸附、非连续多选排序、Chromium/Edge 之外的浏览器。
7. 已接受的 Phase 2 nit：指针拖拽缩放可把图层压到 0.024×0.012 而无最小可交互尺寸；内部剪贴板快照在 reset 后仍可粘贴旧图层；Field 非法输入静默恢复；方向键 auto-repeat 每键一步历史；busy 的 inert 切换后不恢复先前焦点。上述均不改变已在测试中覆盖的正常路径。

## GitHub Actions 远程验证

[Windows verification](https://github.com/chenxi0659/Pixel-Studio/actions/workflows/windows.yml) 在 main 有代码变更时自动运行，也可从 Actions 页手动执行。仅修改 Markdown 或 docs 不触发。工作流只读仓库，不发布 Release 或上传安装包。

运行器使用 Node 24、pnpm 12.16.1、稳定版 Windows x64 MSVC Rust。冻结安装后执行类型检查、Lint、Vitest、Rust 测试和 Tauri 优化构建，再核对锁文件未变化，在 Edge 中测试编辑与实际导出像素。工作流检查 WebView2 运行时，缺失时通过 Chocolatey 安装。最后额外构建启用 ci-smoke 特性的 EXE，WebView2 页面完成加载后执行 scripts/webview-check.js，检查 Fabric 画布、点击 4K 预设，读取宽高输入框。必须收到 3840x2160 且进程返回成功。此特性仅供隔离的 CI 构建，测试完成会自动退出。远程验证不依赖本机 .tools 目录。文件对话框与资源管理器拖放仍需单独验证。

本机可用以下命令独立验证普通发布版。它通过临时 WebView2 配置和本地调试端口操作真实窗口。前两轮 GitHub 运行器无法连接该端口，因此远程测试使用上述应用内检查。将参数替换为实际路径。

```powershell
node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe
```

## Phase 3 首批本地验证（2026-12-25）

- pnpm typecheck、pnpm lint、pnpm test（41/41）、pnpm e2e（Edge 30/30）、pnpm build 均通过。Vite 提示有压缩后超过 500 kB 的分块。
- tests/privacy.spec.ts 核对导出像素、变换后笔迹、撤销、区域删除与重叠效果。tests/opaque.spec.ts 比较仅被遮挡内容不同的两份 PNG 解码像素，并验证透明点滤镜、区外像素和不透明图边缘。
- 系统 Rust GNU 下 cargo test --locked --manifest-path src-tauri/Cargo.toml 通过 1/1，pnpm tauri build --no-bundle 成功。node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe 验证 WebView2 启动与切换 3840×2160。打码交互与像素断言在 Edge 执行。本轮未跑远程 MSVC、安装包和多图内存压力测试。
