# 验收方法

## 2027-01-01 · 阶段 8A

类型、lint、940 项单测、41 项 Rust、前端与 Windows Release 构建通过。15 款字体核验及新 EXE 离线重启、画布像素通过。Edge 全量 451/452 通过，Ctrl+I 选图测试超时。修正测试监听后独立 10/10、联合专项 5/5 通过，未再重跑整套。
- tests/editor.spec.ts 在两次打开之间保持文件选择器监听并断言恰好两次。独立探针原先 10 次中 4 次在第二次点击后收到 cancel，持续监听后 10 次均收到选择器。实际应用代码未改动导入行为。tests/png-sized.spec.ts 新增心形左侧曲线跨 512 行边界的非透明像素验证。

- 字体检查用 `node scripts/verify-fonts.mjs` 和 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --fonts`，使用隔离 WebView2 配置。15 款、84,783,440 字节，OFL 1.1 逐款核对。模拟离线检查预览、许可、项目重开与画布像素。
- `tests/display-scale.spec.ts` 在 Edge 模拟 100%、125%、150%、200%，比较拖动后的透明边界与中文混排 PNG 全部像素。单页依次换到 125%、200%、150%、100%，核验首次按下后上下画布的物理尺寸、移动和撤销。修复前 1016×752 在 125% 仍为 1016×752，修复后为 1270×940。未测实体跨屏。
- `tests/tile-culling.spec.ts` 用 13 张调色图片、区域非等比放大到 18000×1000，检查 90 块内原图调用次数、旋转图和跨块透明边界。独立对照用路由替换回 35b3756 的 image.ts，原图 drawImage 从 1170 次降至 64 次，PNG 字节相同，SHA256 为 5e90813de33a5afa1b513967b67828ec5e6ae409a0fd9ab7a6c21cd82a8cf08d。降幅只针对该例的原图绘制次数。
- 在 Windows 运行 `node --expose-gc scripts/perf-editor.mjs --collage`。测试端解码 PNG 后回收 Node 缓冲，不强制回收浏览器内存。使用独立 Edge 159、1360×840、DPR 1、关闭自动保存，4 张不同 3840×2160 合成图加 296 个副本，同一页面连续 10 轮。含导入、历史、300 层平移缩放、保存、清空、重开、4K 与 8K 下载、尺寸及色值核验。每轮去掉预热后采 60 个帧间隔。
- 每轮 P95 为 11.2–50 ms，最长 61.1 ms，600 帧中 3 帧超过 50 ms。保存 292–668.2 ms，重开 1254.1–1894.8 ms，4K 550.9–768.2 ms，8K 528.2–752.1 ms。导出计时从确认到测试端读完下载，未计 PNG 解码。
- 548 个进程采样点，独立 Edge 进程合计私有提交峰值 2260 MiB，每轮清空 2 秒后 1185–1545 MiB，首轮 1198、末轮 1386 MiB。工作集峰值 2700 MiB，可能重复计共享页。每轮均有回落，未证明内存长期稳定。原始记录保留在本机 .tools/8perf/2027-01-01T08-24-25.122Z.json。早期试跑出现采样器退出、系统空闲不足 2048 MiB，加入采样器重连和测试端内存回收后跑通。成功轮次重连一次。阈值仅用于保护测试机。

## 2027-01-01 · 阶段 7 终验

类型、lint、940 项单测、41 项 Rust、前端与 Windows Release 构建通过。Edge 全量 447 项，445 首次通过，2 项导入超时后重试通过。新增极宽图用例后，阶段 7 单线程专项 16/16，两个超时项与两项大图再次单线程复验 4/4。WebView2 实测原生选图、保存时请求关闭、取消后重试、2048×2048 磁盘像素通过。

18000×900 PNG 的 96 个采样点验证跨块色值和透明度，实测该例单张画布不超过 4096×512。500 张小型合成图、128 列，预览 768×384 用时 2.38 秒，10000×5000 导出用时 4.54 秒，左右取样正确。计时含浏览器回读，单次结果不代表相机原片或其他电脑。

- 全套使用隔离 Vite 配置关闭热更新。复跑 `pnpm e2e tests/contour.spec.ts tests/photo-mosaic.spec.ts tests/mosaic-large.spec.ts --workers=1`。920×620 下检查爱心拼图、滚动区域与底部操作。
- Windows 使用 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --mosaic`。首轮并发构建后 PowerShell 初始化失败，重试通过。辅助程序只向自有测试窗口请求关闭，随后取消保存并重新写出 PNG，验证编辑器仍打开、未新增图层。

生成器仍限 500 张、512 MiB、128×128 格，关闭会清空临时输入。超大图优先维持输出尺寸，单格可能降采样。原始解码、压缩结果和原生传输仍需内存。未测试 500 张高像素相机原片或跨机 DPI。已更新本机开发版 EXE，未重打桌面 0.1.1 安装包。

## 2027-01-01 · 0.1.1 安装程序

类型、lint、939 项单测、31 项 Edge 启动及恢复专项、前端和 Windows Release 构建通过。实测旧包 d3975d2 安装、运行时阻止静默更新、交互取消保留 0.1.0、确认更新到 0.1.1、恢复旧版真实草稿和测试偏好、保留同目录测试文件、同版静默修复、模拟较高注册版本阻止降级。另验全新静默安装、同名图层导出、三份程序六档图标及卸载。隔离注册和目录已清理。 离线手动运行新版安装包，不轮询服务器。便携版不登记安装信息。安装包未签名，缺 WebView2 时可能需要联网。未测其他电脑、断电回滚、实际素材库跨版迁移或第三方安装版，未重跑全套 Edge。

桌面 PixelStudio-0.1.1-Win64 文件夹内的 PixelStudio-0.1.1-Win64-Setup.exe，167723839 字节，SHA-256 为 F1B14EA7F8AFF27BBF88EA8514EDAAE520D3FCA03107CE3FEC65DC4E43E58154。旧分享目录未动。

本机 .tools/upgrade-011/test.ps1 以旧安装包和隔离 WebView2 配置建立草稿。dialogs.ps1 只操作本次启动的安装进程，fresh.ps1 验全新安装。测试目录和卸载注册不存在才允许开始，结束清理仅限本次安装，不删除应用数据。安装版主程序仅三字节打包标记由 UNK 变为 NSS。日志见 test.log 和 fresh.log。

## 2027-01-01 · 项目容量、画布与内存

- `pnpm typecheck`、`pnpm lint`、`pnpm test --maxWorkers=2`（939 项）、Rust 离线测试 41 项、cargo fmt 检查、`pnpm build`（Tauri 前置）与 Windows x64 Release 无打包构建通过。
- Edge 首轮在修改期间运行 440 项，417 通过、7 重试通过、16 失败。修正旧额度断言、启动时自动保存偏好和取色缓冲的半透明舍入。复跑涉及文件 188 项，180 通过、1 重试通过、7 失败。热更新会造成动态加载的 store 与应用实例不同。重启服务后复测全部剩余失败项，最终定向 57/57 通过。未在最终构建后重新完整跑一遍全套。
- `tests/png-sized.spec.ts` 验证 22000×320 跨块透明色、9000×5600 的输出缓冲、50000 宽取消和重试。取色验 256 级 alpha、渐变、预设蒙版。大图专项用 11 张 JPEG 共 132,000,000 像素，保存重开核对原图。另在 1360×840 Edge 下观测拼图稳定后活跃代理 11 张，共 1,328,672 像素，RGBA 约 5.07 MiB。只统计代理位图，不能推算进程峰值。
- `src/project/unlimited.test.ts` 实测 10001 层与超过 4 MiB 的清单序列化、解析。另用四份 65 MiB 测试素材完成 260 MiB 归档写入与解码。回滚测试通过 Vitest mock 或 Playwright 路由模拟受限容器，生产环境使用 ZIP32。历史报告的旧额度已失效。
- Windows 隔离配置实盘打开 9000×7600 BMP（68,401,078 字节），与另一张图拼图后保存、解包逐字节比对及重启重开。调试通道断开后重连同一应用，确认标题和撤销正常。现场脚本和日志位于未跟踪的 .tools 目录。

## 2027-01-01 · 素材累计像素

类型、lint、930 项单测、前端和 Windows Release 构建通过。Edge tests/import-budget.spec.ts 8/8。11 张不同的 4000×3000 JPEG 共 1.32 亿像素，网格拼图保存后清空缓存重开，原图像素和 ID 一致。隔离 WebView2 实盘保存、重启及重开 11 层通过。 保留单图 4800 万像素、64 MiB、项目 256 MiB 和画布尺寸限制。大批原图仍可能耗尽设备内存。此次紧急修复只跑 Edge 导入专项，未更新旧分享包。

## 2026-12-31 · 照片马赛克暂停检查点

最后三项保护前类型、lint、928 单测、桌面构建、马赛克 3 项 Edge、4096×2048 取消重试、920×620 预览和 WebView2 真实选图及 2048 PNG 实盘像素通过。最后修改后原生边界 24 项单测通过。 全量 Edge 有导入超时，末段受收尾时热更新干扰，最终版本尚未全量通过。马赛克独立输出 PNG，临时输入不存项目。已安排本机 2027-01-01 02:03 一次性续接。

## 2026-12-31 · 字符与自定义轮廓

类型、lint、922 单测、前端与桌面 Release 构建通过。Edge 435 项首次通过 431 项，4 项重试通过，轮廓 8/8。WebView2 实测各 20 张图片应用字符与自定义轮廓、撤销。审查后仅补两处提示，随下一轮复验。 轮廓草稿不持久化，字符仅支持单个数字或英文字母。7C 文件在途未随本次提交。

## 2026-12-31 · 爱心与星形轮廓拼贴

类型、lint、882 项单测、前端与 Windows Release 构建通过。Edge 431 项四并发，428 直接通过，2 项重试通过，1 项连续失败。相关 5 项单线程复验全部通过。轮廓专项 4/4，检查 20 张图片的实际导出像素、透明中心、撤销及不足禁用。另实测 30 张排版与 WebView2 两种布局应用、撤销。 并发下 Ctrl+I 文件选择器和裁剪切换存在偶发超时或断言失败，原因待查。分享包按用户要求停在阶段 7 前，未包含本次轮廓功能。画布仍受 8192 单边和总像素限制。

## 阶段 7A 复验路径

- `pnpm test src/core/contour.test.ts src/core/collage.test.ts tests/collage.test.ts` 逐个数量检查点间距与顶点。不同旋转与非对称阴影仍需满足间距和留白。超限和重复应用不新增历史。
- `pnpm e2e tests/contour.spec.ts tests/collage.spec.ts --workers=1` 验证 20 张独立图片预览、导出中心像素、透明中心、画布适配、撤销重做、独立选中及 3 张时禁用。另在 1100×760 Edge 观察 30 张的两种轮廓。
- Windows 在临时 WebView2 配置中通过合成图片事件导入 20 张，应用两种轮廓并撤销。确认预览点数、画布尺寸改变与恢复。临时脚本 .tools/7a-native.mjs 不提交。分享包仍为报告 06 所列 d3975d2。

## 2026-12-31 · 阶段7前的Windows分享版

便携版解压一致。两版离线字体、授权、保存重启、同名分层 PNG 通过。安装版素材、撤销、重开通过，静默安装、卸载均返回 0，六档图标一致，主程序仅三字节安装类型不同。测试安装目录已移除，安装路径值清空。仅重新构建与打包专项，应用基线测试见报告 05。 安装包未签名。缺 WebView2 时需联网。其他电脑与交互安装向导未测试，未发布。

## 2026-12-31 · 离线字体与大图预览验收

预设专项 25 项通过。类型、lint、873 项单测、41 项 Rust、前端和 Tauri Release 构建通过。Edge 首轮 421/426，期间有热更新和超时。失败五项均单线程复测通过，含新增写入中断用例的两批复测 19/19、6/6。WebView2 离线字体授权与重启、区域和选区三格式实写、分层 PNG、自动保存保护通过。四轮 300 层平移帧间隔 P95 为 7.1–28.8 ms，单图 8K PNG 为 0.50–1.49 秒。详见 docs/TESTING.md。 短测存在波动，不能保证持续 60 fps。取消在文件处理边界生效。仅本地构建，未替换桌面旧 ZIP 和安装包，未发布。

本次使用独立 Cargo target、路径映射和完整 dist。先制作 ZIP，再用 tauri bundle -b nsis。首次按原始 EXE 哈希对比忽略了打包标记，改为验证 UNK → NSS 以外逐字节一致。默认卸载保留安装位置，已将本次测试值清空，未删除用户数据。

- ZIP SHA-256 `CDB918BC4C460A87A5DB3CEAFAE7BAA0B18B5611DB30F3BDF085ED5B546B5CB7`
- NSIS SHA-256 `4A0CB44E49DCCFCF094A4C6E98F3AF6575D2716504666ECFB698C27ECC297E8B`

## 阶段 8 复验路径

- 执行 `pnpm e2e tests/preset-snap.spec.ts tests/preset-child.spec.ts tests/preset-interaction.spec.ts tests/font-library.spec.ts tests/export-layers.spec.ts`。包括子图窗口坐标、吸附线和撤销，禁用外网的字体测试，分层导出部分写入和取消，以及导入中止后无新增历史。
- `node scripts/verify-fonts.mjs dist/fonts` 验证构建拷贝。Windows 下关闭测试实例后执行 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --fonts`。使用隔离临时 WebView2 配置，断网加载字体与授权、保存项目、重启并从最近列表打开，比较 Canvas 字样和字重。
- `node scripts/perf-editor.mjs` 在 Windows 启动隔离 Edge，结果存于 .tools/8perf。启动与 8K 前要求至少 2048 MiB 可用内存，采样低于 1536 MiB 或隔离 Edge 私有内存超过 3072 MiB 时中止。不要与其他重型测试同时运行。

2026-12-31 短测。每轮导入四张双色 3840×2160 PNG，编辑和撤销后复制至 300 层，平移 60 帧并回读画面变化，保存项目。撤销回四层，隐藏三层，再连续输出并检查尺寸与两色像素。以下均为本机测量。

| 指标 | 第一轮 | 第二轮 |
| --- | ---: | ---: |
| 导入 / 保存（ms） | 725 / 382 | 618 / 323 |
| 平移帧间隔 P95 / 最大（ms） | 7.1 / 7.2 | 21 / 27.4 |
| 4K / 8K PNG（ms） | 224 / 1491 | 219 / 1344 |
| 私有内存采样峰值 / 清空 2 秒后（MiB） | 1395 / 871 | 1384 / 936 |
| 工作集采样峰值 / 清空 2 秒后（MiB） | 1751 / 1574 | 2038 / 1897 |

主线复验时一次 PowerShell 采样进程在首个样本前退出，未计入成绩。直接运行脚本再测两轮，P95 分别为 7.1 / 28.8 ms，8K 为 504 / 1373 ms，私有峰值 1394 / 1484 MiB，清空后 980 / 941 MiB。

基线 dfbf96c 两轮 P95 均为 7.1 ms，8K 为 1427 / 1307 ms。当前样本不能证明稳定提速或持续 60 fps。两轮各检查到五张可见缩略图，宽度不超过 72 px。多图同时可见的复杂 8K 输出、长时间内存增长与 DPI 切换需另测。

## 2026-12-31 · 安装包统一软件图标

读取主程序、安装包和卸载器的 Windows 图标资源，16、24、32、48、64、256 像素六档逐字节一致。隔离静默安装、启动、同名分层 PNG 与卸载通过。新版安装包 SHA-256 EA35536EC7078BDBC809DF7C4E6C23363D6E6901AC8A524E05AC3512CD175BA1。 仅改打包配置，未重跑应用全量。安装包未签名，资源管理器可能保留旧图标缓存。

## 2026-12-31 · Windows分享包与安装卸载实测

基线 8d99581，pnpm.cmd build 后取 index.html、assets、materials 到 .tools/transfer-8d99581/web。配置 build.json 指向该目录，独立 target 以路径映射和移除符号构建。tauri bundle --ci --no-sign -b nsis 配合临时 nsis.json，简体中文、currentUser、downloadBootstrapper。加载 DLL 由 Tauri 自动带入。安装后与便携版主程序仅安装类型标记 UNK → NSS 三字节不同，DLL 与第三方声明一致。smoke-export-windows.mjs 两版运行 --materials 和 --layers，安装版再跑默认三格式。卸载未请求删除应用数据，已清理残留测试安装路径键。

- PixelStudio-0.1.0-Win64-8d99581.zip · SHA-256 fd11613ca7de279083f005d47777ae0e0710edc531501da1b73667135a08f40d
- PixelStudio-0.1.0-Win64-8d99581-Setup.exe · SHA-256 093e0192dbe7a22131d48ef86a2fd86d4e381792f5716aab0252074bcf9d87f9

ZIP 完整性及解压文件一致。两版均通过隔离离线素材、撤销、保存重启、同名分层 PNG 实盘验证。NSIS 静默指定目录安装和卸载均返回 0，注册项及测试目录已清理，另验三格式共六份图片。 两版均未签名，需 WebView2 Runtime。未测试缺运行时的电脑、交互安装向导和其他机型。未接入的字体资源未打入分享包。

## 2026-12-31 · 字体资源与图层缩略图交接

node scripts/verify-fonts.mjs 核验 15 款共 84783440 字节。资源智能体独立 Edge 加载通过，图形智能体缩略图单测 3 项通过。磁吸 Edge 25 项及最终 3 项、类型检查通过。 阶段 7 按用户要求延期。字体仅资源就绪，界面、性能和桌面终验均未完成。当前 EXE 仍为阶段 6。

## 2026-12-31 · 预设子图磁吸专项通过

修复 5 CSS 像素浮点边界和高分屏滚轮测试。手势单测 3 项、Edge 预设 25 项、最终磁吸复验 3 项及类型检查通过。 资源与缩略图另批提交。未做新桌面构建、全量或独立终审。

## 2.0 阶段 6 · 导出 · 2026-12-30

- **报告 66** 最终类型检查、Lint、863 单测、Rust fmt 和 41 测试、Edge 419/419、前端与 Tauri release 构建通过。Windows 隔离实盘验证三格式各两张及两张同名 PNG 的目录、编号和像素。 分别导出不含其他图层的遮挡。浏览器写锁仅限同源，失败时须检查目录。未测安装包、其他桌面系统或真实系统剪贴板。前端主包 1075 kB 有体积提示。

- 最终证据位于本机 .tools/6c-final-edge.log、6c-final-desktop.log、6c-final-folders.log、6c-final-images.log。pnpm.cmd e2e --workers=3 全量一次通过（5.6 分钟）。首轮旧艺术风格测试在 Web Lock 写完前读取，已改为等待载入按钮。另两项图层树和素材插入在热更新时失败，未复现。浏览器 OPFS 实写含同源并发和已有目录冲突。
- Windows 复验用 node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe，另带 --layers 测分层。首轮目录选择器的控件编号与假设不符，改为验证所属进程、窗口标题、唯一可见输入框和临时路径。最终 EXE SHA-256 B9102400A881C60FA5FA01C08DE0AC7300E4054AE2057B76B620754068CD18E3。区域 120×100、选中 240×160 三格式和分层 240×160、120×80 均实盘解码通过。

- **报告 65** 手势 22 项，Edge 区域与 PNG 12 项，补强后区域与隐私 16 项通过。类型和局部 ESLint 通过。 选区限本次打开，不写入项目。6C 文件在途，未跑全量及桌面构建。

- **报告 64** `.tools/6a-red-63` 点击 PNG 旧版直出，未见设置，0/1。修后 `6a-entry-64` 三个 `export-*` 和 `png-area`、`png-sized` 32/32，`6a-safety-64` 的 `privacy`、`phase2`、`editor`、`preset-interaction` 38/38。`6a-green-64`、`6a-guard-64` 宿主中断不计。G 建议补强 Esc，`6a-escape-64` 1/1。`pnpm.cmd typecheck`、改动 TS/CSS 局部 Prettier、TS 局部 ESLint、三个桌面脚本 `node --check` 通过。剪贴板替身，未跑桌面。

## 2.0 阶段 5 · 离线素材 · 2026-12-30

- **报告 62** `8fe79d1` 新增 `modes` 23、`imports` 35、`editor` 9、`adjust` 43、`layers` 41。`node .tools/5-packs.cjs check` 13 批 54 文件 **404/404**。F 用 Python `-B` 从 376 处测试声明独立复算 404 个 ID，核对标题、文件、行列、Edge 通道和 `.last-run.json`，计入批次均单次通过，无重复、遗漏或跳过。G 复核 §10、§18 第 9 项通过。
- `edits`、`tools` 中断未计，`editing` 三 worker 51/52 也整批排除。`tests/editor.spec.ts:239` 的 Ctrl+I 等待文件选择框 30 秒超时一次。改用 `editor` 和 `adjust` 补齐相同 52 项，额外 `5-shortcut-62` 单 worker 连过 3 次，`5-concurrent-62` 宿主中断，`5-concurrent-62b` 原九文件三 worker 52/52 通过，额外验证不计入 404。普通导入、快捷键及该测试与旧版无差异，根因未确认。
- 同报告 60 的 EXE，本机 `node .tools/5-verify-all.mjs src-tauri/target/release/pixel-studio.exe --materials` 在隔离 WebView2 断网后按 `reviewed.json` 逐文件读包，文本归一化 LF，再核对 SHA-256。2,988 份均匹配，其中 8 JSON、23 TXT、2,745 SVG、202 WebP、10 JPEG。三路依次解码所有 2,957 张新增图片并缩至 96×96 检查可见像素，全部通过，无外部 HTTP(S) 请求。该补充探针仅在本机；可提交复验入口为报告 60 的 `--materials`。未逐项操作插入和导出，Windows 自定义包导入未实跑。
- **报告 61** `8fe79d1` 的 `5-packs-` 新增 `materials` 26、`startup` 19、`presets` 52、`recovery` 23，均单次通过。`layouts` 中断后以 `presets` 补齐。累计 35 文件 253/404。
- **报告 60** `8fe79d1` Tauri CLI 再次中断，保留同版 Vite 产出，`src-tauri` 下 `cargo build --release --locked --offline --features tauri/custom-protocol -j 3` 1 分 08 秒通过（单任务曾中断）。EXE 144,034,477 字节，SHA-256 `19D8104B241AC48541661065CB72C809FBF5FB035C3D3693D0CF08CD12B717E6`。
- `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --materials`（临时目录设在本机 TEMP 的 opencode 下）通过。隔离 WebView2 配置和子进程，禁用页内剪贴板。启动后模拟断网，`navigator.onLine=false`，清单 2,973 项。检查原创说明、熊猫、影院宽银幕相框、赛博朋克 · 涂鸦板的预览非空、作者、使用条件、来源和许可正文，逐层插入撤销重做。原生保存后核对三层、PNG 尺寸、相框中心透明、WebP 原字节。重启后断网从最近项目打开，确认无历史、收藏可插入撤销，磁盘字节未变。检查期间无外部 HTTP(S) 请求。未测冷启动全程网络、安装包。
- `node .tools/5-packs.cjs list` 54 文件 404 项，`output` 42、`masks` 22、`phase3` 27、`files` 42 全过。`text`、`phases` 中断由 `phase3` 补齐。累计 19 文件 133 项，未计旧版。脚本增加 public 基线检查。
- **报告 59** `5-original-59` 原创降级及归档 4/4；`5-red-59` 原创说明缺失、200 HTML 回退页和本机包晚到挤走第 48 张，三项均失败。`MaterialLibrary` 按 `collection` 区分外部包，拒绝 HTML 和空许可；按选中 ID 推导页码。`5-green-59` 含真实熊猫许可 4/4。`pnpm.cmd typecheck`、`lint`、六文件 Prettier、`test --reporter=dot --maxWorkers=3` 69 文件 832 项通过。`tauri build --no-bundle -- -j 1` 前端通过，JS 1,067.22 kB 有体积提示，Rust 编译再退 4294967295。脚本新增 `--materials`，仅语法检查和审查。
- **报告 58** F 独立按历史声明、清单、九批 JSON 和 `.last-run.json` 比对 ID、位置、标题、通道、单次结果。补回 `output` 42、`masks` 22，旧版 `f6bc9d9` 冻结 45 文件 331/400。`5-run.cjs check` 正确拒绝跨版累计。`3b3354b` `pnpm.cmd typecheck` 通过，`pnpm.cmd tauri build --no-bundle -- -j 2` 首次在前端、重试在 Rust 编译阶段退出 4294967295；后一次前端构建完成，主 JS 1,067.02 kB（体积提示）。
- **报告 56** `5-offline-autosave` 中断无完整结果。`modes` 23、`edits` 52（含调色 15）、`imports` 35、`layers` 41 全过。`node .tools/5-run.cjs check` `f6bc9d9` 35 文件，累计 267/400。
- **报告 55** `f6bc9d9` 执行 `pnpm.cmd tauri build --no-bundle -- -j 2` 1 分 10 秒，23,310,972 字节，SHA-256 `CDB369B73A88BD33C65A3E43E84D340D0706BCFA6D08128F5B3101ACA37F1671`。`node .tools/5-native.mjs src-tauri/target/release/pixel-studio.exe --materials` 通过，沿用报告 50 的独立进程、临时路径和 PID 检查，禁用页内剪贴板。进入编辑器后 WebView2 模拟断网，确认 `navigator.onLine=false`，16 张解码及 128 方形采样均非空，五张彩色图案及胶片透明抽检通过。收藏雏菊、插入撤销重做，恢复网络模拟后原生保存，验 312×384 层及 1248×1536 PNG。重启同配置从最近项目打开，断网复验预览、收藏、插入撤销和文件未变。未测安装包和桌面自定义入包。`node .tools/5-run.cjs list` 基线 54 文件 400 项，`library/presets` 中断未计，双 worker `materials` 22、三 worker `startup` 42、`layouts` 52 补齐，累计 116。
- **报告 54** `5-review-red2` 移除外部文件后同图复用保存报找不到文件，收藏后按钮失焦，两项均复现；连续空格包名修前也能重复创建。改为复制已核实的字节、解除忙碌后恢复焦点、包名合并空白。中断及测试定位问题重跑，拒绝存储测试给插入留 12 秒窗口；双窗切到当前操作页。G 复核后修正模拟实例断言。`pnpm.cmd e2e tests/library.spec.ts tests/library-insert.spec.ts --workers=2 --reporter=list --output=.tools/5-library-54` 11/11，通过真实重启 Edge 配置、收藏合并、IDB 事务强制中止、删除包后历史和项目原图、选图取消焦点、风格切换和多选恢复。`pnpm.cmd typecheck`、`lint`、改动 TS/CSS/配置 Prettier、69 文件 832 单测、`build` 通过。主 JS 1,063.20 kB，仍有 500 kB 提示。桌面与全量未跑。
- **报告 53** `pnpm.cmd test tests/library-catalog.test.ts` 15/15，`verifyLibrary()` 用 Node 直接核实通过，`pnpm.cmd typecheck`、清单 ESLint 通过。存储模拟 9/9。两名绘图分别用 Python `-B` 检查 XML、比例、引用与透明区域，主线复查元素和 SHA-256。`5-ui-52` Edge 7/8，F 的 `library-insert` 四项全过，含断网首次预览、重复插入、清单超限无历史、重开后逐字节比对 4× alpha 和不透明 RGB。`library` 中拒绝 IndexedDB 时插入 HELLO 等候 5 秒仍处于操作中，`5-limited-53` 单独重试 1/1。未计为全量结果。

## 2.0 阶段 4 · 艺术拼贴 · 2026-12-30

- **报告 50 · 阶段 4 通过** `canvas` 退出 4294967295 无完整结果，双 worker `masks` 22、`text` 27 补齐，三 worker `files` 42。`node .tools/4c-run.cjs check` 11 批 52 文件 389/389。F 独立对比 `8a463e9` 的 361 处声明、清单、JSON 和 `.last-run.json`，389 个唯一 ID、标题、位置均匹配，msedge 单次全过，无重复、遗漏、跳过、重试或波动。Git 核对应用和测试无差异。
- 报告 48 的 EXE 实跑：`node .tools/4c-native.mjs src-tauri/target/release/pixel-studio.exe --art` 通过。本机脚本沿用 `scripts/smoke-export-windows.mjs` 的子进程、临时路径、配置和原生对话框校验，禁用页面剪贴板，合成两张 PNG。保存 V2 A，开启双写，保存「晴日」撕纸配方，应用后 A 未变。Ctrl+S 提示另存 B，B 与草稿相同；右移 1 px 后双写字节一致，原图逐一比对。新建清稿，同配置重启，打开 A，载入「晴日」再应用，A/B 未变，撤销恢复干净。未测 V3 实盘和安装包。
- **报告 49** `4c-library-` 三 worker `edits` 37、`export` 42、`layers` 41，双 worker `budget` 35 全过。累计八批 41 文件 298/389。导出剪贴板测试使用替身。
- **报告 48** `8a463e9`：`pnpm.cmd tauri build --no-bundle -- -j 2` release 1 分 17 秒，23,286,396 字节，SHA-256 `5D51825B29EF7CDD4967A9A459E4C39F7B5C45F1E099141399930E0E698ED843`。未实跑。相对 `d6fa267` 原生、脚本、依赖和 Playwright 配置未变，原生与 Python 历史见报告 29。`node .tools/4c-run.cjs list` 前缀 `4c-library-`，按报告 21 核验。三 worker `art` 30、`presets` 52；`drafts` 退出 4294967295 无 JSON，双 worker `recovery` 23、`autosave` 38（模式 23、调色 15）补齐。18 文件 143/389。
- **报告 47** G 独立 Node 内存复验：双写 V2/V3 普通与艺术互切均在 10 秒开始打包，24 组异步竞争、60 组资格及 12 份新旧读器对照通过。另一名 G 复验锁和原名称问题通过。`4c-lock-47` Edge 5/5 含双窗口锁、过期快照和键盘焦点。再补 U+2060、U+2800 和旧名称编码区分单测，`pnpm.cmd test --reporter=dot` 67 文件 808/808，类型、Lint、28 文件 Prettier、`git diff --check` 和 `pnpm.cmd build` 均通过（中途并行类型与 Lint 中断，已重试）。JS 987.56 kB 体积提示。
- **报告 46** `autosave.test.ts -t ten-second` 每秒改变文件资格，修前第 10 秒未写，修后只写最新草稿、下一次恢复双写。跨项目粘贴测试改用公开 `add`，`autosave`、`art-storage`、`preset-write`、`preset-dissolve` 68/68。`pnpm.cmd typecheck`、Lint、28 文件格式、67 文件 802 单测通过。前端构建一次宿主中断，单独复跑通过，JS 986.36 kB 体积提示。4C G 的 Node 交错写入和 jsdom 确认焦点问题待修。
- **报告 45** `tests/art-presets.test.ts` 22/22、类型、六文件 Prettier 和 ESLint 通过。`4c-custom-45` 与并行类型检查宿主中断，单独重试类型、`4c-solo-45` 单 worker `tests/art-presets.spec.ts` 3/3。临时目录同配置两次启动 Edge 验证 920×620、保存九参数、换项目载入后一次应用撤销；另测重名、写入受限、删除、坏记录和拒读。未实跑桌面版。
- F `.tools/4b-f45/` Node 路径探针 4,704 个角度组合、1,440 组布局（1,140 成功、300 空间不足）、120 次合成、900 次隐藏或单独打码拦截。完整装饰外框与画板相交时可能只导出透明边；极端非等比拉伸下阴影可能在短轴截断，留阶段 6 像素复核。G 内存验证 6 组复制、嵌套预设、紧凑 V1、旧读器拒绝新字段。模拟时钟每秒撤销/重做，双写首次草稿延至 16.5 秒，待修。
- **报告 44** `f7ca868` 加八个暂存文件。`pnpm.cmd typecheck`、`lint`、相对 `7c02cc5` 的 20 个源码和测试 Prettier、暂存差异检查通过。`art-style.test` 和 `art-storage.test` 34/34。`pnpm.cmd e2e tests/art-style.spec.ts tests/preset-storage.spec.ts -g 4B --workers=2 --reporter=list --output=.tools/4b-integrate-44` Edge 4/4，含实际画布、取色、1× 和 4× PNG、半透明与选中导出、窄窗撤销重开、旧件写入限制（真实草稿、模拟原生 IPC）。定向结果不累计进最终全量。
- **报告 42 · 4A 通过** F 以 Python `-B` 对照 Git 276 份输入、清单和 14 份 Edge 结果及各自 `.last-run.json`。380 个唯一 ID 与套件、源码位置和标题相符，`msedge`，单次通过，无遗漏、重试、跳过、波动或意外。`masks`、`files`、`recovery`、`imports` 不计。G 核对 §8、§18 第 8 项及重排三项 Edge。主线修正矩阵基线和文案。透明度零的可见图层仍参与布局。
- **报告 41** `384248e` 接回 `crop` 22、`text` 27、`pixels` 23、`storage` 24、`ui` 18。`node .tools/4a-run.cjs check` 核实 `8c4afa5` 修后 14 批 50 文件 380/380，pending 为空；`git diff --name-only 8c4afa5` 仅文档，`Get-FileHash` 核实 EXE 与报告 39 一致。无复跑。
- **报告 40** 双 worker `edits` 43、`export` 28；`imports` 退出 4294967295 无完整报告，单 worker `budget` import-budget 和 layer-budget 10、双 worker `refs` ink、layer-references、marker、opaque 25 补齐。双 worker `layers` layer-context、layer-style、layer-tree 41 通过。`4a-sides-` 九批 266/380。
- **报告 39** 修后 `pnpm.cmd tauri build --no-bundle -- -j 2` release 58.56 秒，23,284,020 字节，SHA-256 `CD546B7E797B1D0E2AB69FC1A0645336F7E0A460673F83778D64526D10954C6E`。未实跑 EXE。与 `d6fa267` 对照原生、脚本、依赖及 Playwright 配置无差异，原生 35 和 Python 15 沿用报告 29。`node .tools/4a-run.cjs list` 新基线 `8c4afa5`，前缀 `4a-sides-`，按报告 21 核验。双 worker `entry` 重排和启动 22，`presets` 七文件 51。`recovery` 退出 4294967295 无完整报告，双 worker `drafts` migration 和 phase4-recovery 23、单 worker `autosave` autosave-modes 23 补齐，累计 119/380。
- **报告 38** `a7e31e4` 首次 Tauri 和合批 Edge `art` 中断，单独 `-j 2` release 59.39 秒，EXE 23,284,348 字节 `0D804DAD…80E8E479`。`4a-board-` 的 `arrange` 3、`startup` 19、`canvas` 25（补 `render` 中断）、`child` 26，73/380 冻结。G 只读核对布局、store、键盘和画布路径，内存 10,000 组中 8,394 个成功组重放无误；16 组事务及 V2 往返、百图历史通过。
- F 用 `.tools/4a-f37/short.mjs` 发现 1080 方板双 400×300 图，重心 seed 75 → 堆叠 1 → 重心 75，倾角 45、散落 100 时偏移 184.715404 px。主线新回归先失败，再仅在最终侧边比较允许 `8 × Number.EPSILON × 最大包围边长` 的误差。F 复验偏移 1.14×10⁻¹³ px，`sides.mjs` 核算 87,917 个位置，77 个选边误差清零。修后三套重排 50/50、64 文件 744/744、类型、Lint、两文件格式和前端构建通过；JS 975.09 kB 有体积提示。
- **报告 37** `pnpm.cmd test src/core/artLayout.test.ts tests/art-rearrange.test.ts tests/art-compat.test.ts --reporter=dot` 三套 49 项，`pnpm.cmd test --reporter=dot` 64 文件 743 项，`pnpm.cmd typecheck`、`pnpm.cmd lint`、九文件 Prettier、`pnpm.cmd build` 通过。主 JS 975.04 kB 有体积提示。V1/V2 使用真实 PNG 包，单测替代 Image 解码，比较重开素材字节。接手时 `.tools/4a-entry-36` 两项失败，`4a-stage-37`、`4a-repeat-37`、`4a-precision-37` 仅余通过标记，均不计入正式清单。

## 2.0 阶段 3 · 预设蒙版 · 2026-12-30

- **报告 34 · 3G 验收通过** F 用 `python -B` 独立比对 `.tools/3g-start-list.json`、14 份报告、各目录 `.last-run.json` 和 Git `d6fa267`。49 文件、377 个唯一 ID、套件、标题与源码位置一致，均 `msedge`，每项单次 `passed`，重试、跳过、波动、意外、遗漏、重复均为 0。`entry`、`child`、`imports`、`crop` 中断目录未计入。双 worker `files` 21.406 秒：privacy 10、project 14；`ui` 11.449 秒：sampler 2、text-placement 8、tone-composite 1、tooltip 5、transform-budget 2。G 复核 §12.1 和 §18，未发现阻塞。19 项启动已包含在全量内。真实 Windows 最近项目见报告 29；原生索引占用时可能显示空列表，模拟 IPC 报错的提示只覆盖接口失败。未实测本版 V3 桌面双写、强退与安装包。
- **报告 33** 接手 `1d69bf4` 时已有 `files` 24、`ui` 18。执行 `node .tools/3g-run.cjs check`，`d6fa267` 共 14 批 49 文件 377/377，pending 为空。`git diff --name-only d6fa267 HEAD` 仅文档，工作区干净，`Get-FileHash` 核对 release EXE 与报告 29 的 SHA-256 一致。没有重跑两批、构建或桌面专项。
- **报告 32** 三 worker `layers` 41；`crop` 中断无 JSON，双 worker `masks` phase2-independent、phase2 22 补齐；双 worker `text` 27、`pixels` 23 全过。十二批 42 文件 335/377。
- **报告 31** 三 worker `art` 43、`export` 28；`imports` 退出 4294967295 无 JSON。双 worker `budget` import-budget 和 layer-budget 10、`refs` ink、layer-references、marker、opaque 25 补齐。八批 30 文件 222/377。
- **报告 30** `child` 退出 4294967295 无 JSON。`render` 三 worker 其余预设 25、`reopen` 双 worker preset-child 和 preset-storage 26，`recovery` 三 worker migration、phase4-recovery、autosave-modes 46 全过。与 `startup` 合计 116/377，已补齐 `entry` 和 `child`。
- **报告 28–29 · 3G** 接回 `a084458` 启动 Edge 18/18；补充关闭和跳过操作后 `.tools/3g-close-red` 0/3 → `3g-close-fixed` 3/3。`cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 启动时索引独占 34/35 → 35/35，Rust fmt 通过。F `python -B scripts/test_smoke_clipboard_windows.py` 模拟 15/15，无系统剪贴板操作。类型、全量 Lint、`git diff --check`、61 文件 694 项 Vitest 通过。48 份新增或修改的前端、测试及脚本文件 Prettier 通过；五份旧测试 import-budget、phase2、phase3-regressions、phase3-text、project 经 `git show` 确认修改前就不符合格式，保留原有排版。
- `pnpm.cmd build` 首次宿主中断，单独重跑通过。主 JS 968.42 kB，仍有 >500 kB 提示。`pnpm.cmd tauri build --no-bundle -- -j 3` release 54.20 秒，EXE 23,282,300 字节，SHA-256 `28CF1786D795E3B73C8A8FC0234D430C78C742074B9CB32F0485F6D4B4C8D418`。`node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --recent` 通过：空列表开始，隔离 WebView2、原生保存 A/B，同配置重启、B 移走不重建、A 重开激活后置顶、改 X 960→961 后手动保存。核对清单、内嵌 PNG 及 B 原字节。脚本只操作独立临时目录，复核目录身份、PID 和配置路径，使用合成事件并禁用页面剪贴板。
- `node .tools/3g-run.cjs list` 自 `d6fa267` 生成 `.tools/3g-start-list.json` 49 文件 377 项。沿用报告 21 的 `check` 规则。三 worker `entry` 退出 4294967295 无 JSON；双 worker `startup` 两套 19/19。报告 28 的定向结果不累计。
- **报告 25 · 3F 通过** 单 worker `privacy` 10、`files` project 14，双 worker `ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。`node .tools/3f-run.cjs check` 核实 `7d460bb` 共 18 批 47 文件 358/358，pending 空。另用 `python -B` 对比清单与结果的 ID、文件、标题、行列及 `tests/*.spec.ts`，358 个唯一 ID、358 次 passed、零跳过/波动/意外结果，通道均为 `msedge`。报告 21–23 的三个中断批次均有完整替代结果。`git diff --exit-code 7d460bb -- src tests src-tauri scripts package.json pnpm-lock.yaml index.html '*.config.ts' 'tsconfig*.json'` 无差异。单测与双构建见报告 20。V3 项目用真实浏览器读写、Worker 和 IndexedDB，原生 IPC 用模拟；本版 EXE 未实跑。
- **报告 24** 双 worker `crop` phase2-independent、phase2 22，`text` phase3-regressions、phase3-text 27，`pixels` picker、png-area、png-effects、png-sized、png 23。十五批 40 文件 316/358。
- **报告 23** 双 worker `imports` 退出 4294967295 无 JSON。单 worker `budget` import-budget、layer-budget 10，双 worker `refs` ink、layer-references、marker、opaque 25 补齐；双 worker `tree` layer-style、layer-tree 13，单 worker `menu` layer-context 28。十二批 31 文件 244/358。
- **报告 22** 单 worker `modes` autosave-modes 23，三 worker `art` adjustments、annotations、collage、color-adjustments 25。三 worker `edits` 退出 4294967295 无 JSON；同文件双 worker `tools` decoration、detail-adjustments、drawing-tools、edit-budget 18。三 worker `export` editor、export-clipboard、export-formats、export-retry 28。八批 22 文件 168/358。
- **报告 21** `7d460bb` 下 `node .tools/3f-run.cjs list` 生成 `.tools/3f-center-list.json`，`node .tools/3f-run.cjs <批名> <并发> <文件名不含扩展名…>` 用 `PW_CHANNEL=msedge`、`pnpm.cmd e2e`、`--reporter=dot,json`、独立输出目录。`check` 复核输入差异、通道、唯一 ID、文件/标题/行列、单次通过及 `.last-run.json`。`child` 双 worker 子图+存档 26；`render` 三 worker 其余五份预设 25。双 worker `recovery` 退出 4294967295 无 JSON，单 worker `migration` 11、`drafts` phase4-recovery 12 补齐。四批 9 文件 74/358。
- **报告 20** `.tools/3f-pixel-compare`：预设与参考图 (224,204) 均为 `[180,51,101,255]`，拆出后直接绘制与 PNG 均为 `[180,51,102,255]`。改用中心定位 `3f-pixel-center` 仍 7/8。放大保留矩阵、缩小先合成尺寸，`pnpm.cmd e2e tests/preset.spec.ts tests/preset-render.spec.ts --workers=1 --reporter=dot --output=.tools/3f-pixel-scale` 8/8，21,504 像素四路严格相等。F 纯计算 8,100 组 48,600 点最大绝对误差 2.91×10⁻¹¹，两个极值仍为有限跨度。`3f-reopen-20` 按当时 `preset-child` 行 310、329、350 测换图重开 3/3，追加分支后 `3f-branch-20` 行 329 复验 1/1。Windows 经 `pnpm.cmd` 筛选标题时竖线被解释，改按行号。
- `pnpm.cmd typecheck`、`pnpm.cmd lint`、三文件 Prettier、`pnpm.cmd test --reporter=dot` 61 文件 691/691、`pnpm.cmd build`、`pnpm.cmd tauri build --no-bundle -- -j 3` 通过；追加测试分支后类型、单文件 ESLint 和格式再次通过。主 JS 958.19 kB 有体积提示。release 44.15 秒，EXE 23,109,122 字节，SHA-256 `3E382759A8BEAF0758EFA8A73D70A75369035C5F9BE7AADA88BAB9F8B433F6C3`，未实跑。`git diff --exit-code bc6d3bf -- src-tauri scripts package.json pnpm-lock.yaml` 通过，原生与 Python 沿用报告 16。F 核实旧清单 Edge 通道位于 `filteredProjects[0].use.channel`，本机脚本已改为严格检查。修后全量仅用 `3f-center-`。
- **报告 19** `ae6ee36` 已有 `.tools/3f-final-list.json`，`list` 拒绝覆盖；`node .tools/3f-run.cjs check` 核入 `child` 两文件 25/357。`render` 24/25 排除，`pnpm.cmd e2e tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/3f-pixel-19` 单跑同样失败，拆分后 21,504 个原可见像素中有 1 个改变，断言要求零差异。
- **报告 18** `pnpm.cmd e2e tests/preset-render.spec.ts -g 3F --workers=1 --reporter=dot` 输出 `3f-zoom-red`：第三图 (10,0) 透明 0/1；组合缩放后 `3f-zoom-after` 1/1，再防乘积下溢后 `3f-zoom-final` 1/1。取色及 1×、4× PNG 对照邻窗、内部、边界及透明区。F 复验 5,760 组、34,560 点最大误差 7.28×10⁻¹² px，两类重排后局部尺寸 2e9、float32 有限；C 复核键盘无阻塞。
- 修后 `pnpm.cmd typecheck`、`pnpm.cmd lint`、两文件 Prettier、`pnpm.cmd test --reporter=dot` 61 文件 691/691、`pnpm.cmd build` 通过。JS 958.16 kB 有体积提示。`pnpm.cmd tauri build --no-bundle -- -j 3` 首次构建宿主中断，独立重跑 release 46.53 秒通过，EXE 23,107,586 字节，SHA-256 `6448581D8B58C29F08101205AB9FF53F5AD9881D227D71A68E55BDEB6F7F8B05`，未实跑。`git diff --exit-code bc6d3bf -- src-tauri scripts package.json pnpm-lock.yaml` 通过，原生与 Python 见报告 16。
- **报告 17** `bc6d3bf` 前端构建通过（957.87 kB 提示），`3f-full-child` 宿主中断无 JSON，后续代码变化使旧清单作废。C 提示长按 Enter 误取消、撤销令按钮失焦。主线 `pnpm.cmd e2e tests/preset-child.spec.ts:110 tests/preset-child.spec.ts:149 tests/preset-child.spec.ts:210 --workers=1 --reporter=dot --output=.tools/3f-keys-red` 1/3，修后加 `:234` 及 `3f-keys-after` 4/4。涵盖 Tab、空格、同 ID 窗口改图、普通层来源消失与外部焦点。类型、Lint、三文件格式通过。
- G 内存验证 8 组复制、24 组极值、2,048 点最大误差 7.50×10⁻¹² px，七步事务 V3 往返。F `.tools/3f-f16` 独立验证 4,320 组重排（3,100 接受、1,220 拒绝）、24,800 点、180 组复制、240 候选、36 次重排分离与 32 次复制粘贴。主线复跑 `node --import ./.tools/3f-f16/hook.mjs .tools/3f-f16/draw.mjs` 和追加 `float` 参数：第三图重排后局部 `drawImage` 尺寸分别为 Infinity 和 1e39，后者转 float32 也溢出。均为模拟 Canvas，未作像素结论。
- **报告 16** `7d8d3ec` 后接回 14 份修改。`3f-source-repro` 的失败记录显示撤销后换图来源仍为 `window:w2`，`3f-source-after`、`3f-pages-16` 有通过标记，待全量逐项复核。`pnpm.cmd test src/core/copyPresets.test.ts tests/preset-edit.test.ts tests/preset-reflow.test.ts tests/preset-layouts.test.ts --reporter=dot` 77/77；全量 `pnpm.cmd test --reporter=dot` 61 文件 691/691，类型、全量 Lint、改动文件 Prettier 通过。`cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`、`cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 24/24、`python -B scripts/test_smoke_clipboard_windows.py` 15/15 通过。
- **报告 13–15** `preset-dissolve` 12、`preset-reflow` 14，含真实 4 MiB 上限、拒绝保持重做、V3 往返。`pnpm.cmd e2e tests/preset-child.spec.ts -g '3F' --output=.tools/3f-child-15 --reporter=dot` 5/5，包含 `3f-child-14` 的两项；在 480×240 画板分别取样顶层移入、Esc 复原及 80 px 间隔中的移出图，另验 920×620 和选图返回。类型、Lint、十二文件格式通过，追加三项后类型和该测试文件 ESLint 通过。
- **报告 12** `3f-initial-red` 背景打码锁 Delete 仍一律拒绝；修后 `3f-release` 存档和双父 2/2、`3f-release-blocked` 全锁父级解锁 1/1。单测 `preset-history`、`preset-parent`、`preset-edit` 52/52。`3f-release-suite` 宿主中断不计，阶段全量统一覆盖。
- **报告 10 · 追加交互专项** `f59dbc1` 在原文件末尾追加用例，既有 343 项及应用代码不变。`pnpm.cmd e2e tests/preset-interaction.spec.ts:356 tests/preset-interaction.spec.ts:391 --workers=1 --reporter=dot --output=.tools/3e-pointer-10` 2/2，5.3 秒。首次按标题筛选时 Windows 命令解释器处理了 `|`，未启动测试，改用行号。八个控制点按边向内拖动，逐一核对窗口坐标、邻窗、图片和一步撤销；窗口并集外同一点验证纯色、图片背景可选，透明不命中，并核对图片及透明 PNG 像素。`pnpm.cmd typecheck`、`pnpm.cmd lint`、`pnpm.cmd exec prettier --check tests/preset-interaction.spec.ts` 通过。原 `3e-lock-` 清单保持 343 项，两项另计。
- **报告 09 · 3E 通过** 双 worker `pixels` picker、png-area、png-effects、png-sized、png 23；单 worker `privacy` 10、`files` project 14；双 worker `ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。`node .tools/3e-run.cjs check` 核对 17 批、47 文件 343/343，pending 为空，跳过、失败、波动均为零。核对 `69b7a45..a461396` 业务、测试和构建配置无变化，沿用报告 05 双构建与全量单测。V3 存档专项使用真实 Worker、IndexedDB 和模拟原生 IPC；本版 EXE 未实跑，旧 Windows 专项不能替代 V3 实机验证。
- **报告 08** F 独立解析前十一批，229 个唯一 ID、文件/标题/行列、单次通过及 Edge 配置相符。G 核查 §7 无 3E 阻塞。双 worker `masks` 宿主退出 4294967295 无 JSON，同两份文件 phase2-independent、phase2 用 `crop` 22/22；双 worker `text` phase3-regressions、phase3-text 27/27。`check` 共十三批 35 文件 278/343。
- **报告 07** `20efaa6` 对照 `69b7a45` 仅文档。沿用报告 05 的 `check` 补记 `export` 三 worker editor、export-clipboard、export-formats、export-retry 28，`imports` 双 worker import-budget、ink、layer-budget、layer-references、marker、opaque 35，`tree` 双 worker layer-style、layer-tree 13，`menu` 单 worker layer-context 28。`layers` 缺 JSON 未计。共十一批 31 文件 229/343。
- **报告 06** `69b7a45` 双 worker `restore` 中断无 JSON。单 worker `archive` migration 11、`drafts` phase4-recovery 12、`modes` autosave-modes 23，三 worker `art` adjustments、annotations、collage、color-adjustments 25，`edits` decoration、detail-adjustments、drawing-tools、edit-budget 18。逐项核对七批 18 文件 125/343。
- **报告 05** `e5d5613` 后 `pnpm.cmd e2e tests/preset-storage.spec.ts -g 'V3 图片背景' --workers=1 --reporter=dot` 输出到 `.tools/3e-lock-before` 0/1（透明按钮仍可用），修后 `3e-lock-after` 1/1。F 编辑单测首轮 23/25，修正校验后项目引用，25/25。G 只读内存探针验证三类替换拒绝 33、解锁后成功 12、V3 往返 4、React 静态组合 8。主线 `pnpm.cmd typecheck`、`pnpm.cmd lint`、五文件 Prettier、`pnpm.cmd test --reporter=dot` 59 文件 659、`pnpm.cmd build`，Rust fmt、离线 24、Python `-B` 15 通过。`pnpm.cmd tauri build --no-bundle -- -j 3` 首次与 Edge 同时中断，单独复跑成功，EXE 及体积见报告 05。
- 修后 `node .tools/3e-run.cjs list` 用独立 `.tools/3e-lock-` 前缀，47 文件 343 项。`node .tools/3e-run.cjs <批名> <并发> <文件名不含扩展名…>` 经 `pnpm.cmd e2e tests/<文件>.spec.ts … --reporter=dot,json --workers=N --output=.tools/3e-lock-<批名>` 写 JSON，`check` 查清单 ID、文件、标题、唯一单次通过及 `.last-run.json`。双 worker `interactions` preset-interaction、preset-storage 19，三 worker `render` 另外五份预设 17。`presets`、`migrate` 宿主退出 4294967295 无 JSON，未计。
- **报告 03–04** `cba4c5c` 后接回 7 份源码和测试，主线强化断言。`pnpm.cmd typecheck`、`pnpm.cmd lint`、七文件 Prettier 和 `pnpm.cmd test --reporter=dot` 59 文件 656/656。`node .tools/3e-run.cjs list` 47 文件 342 项，`check` 核入同源码调色 7、标注 6、自动拼图 8。双 worker `interactions` 预设交互和存档 18，三 worker `render` 其余五份预设和 color-adjustments 21，通过 60/342。`recovery` 退出 4294967295 无 JSON 不计。G 只读内存检查 150 组恢复按钮及拦截组合通过；另复现锁定图片背景仍能换为透明、纯色和新图。
- **报告 112、01–02（历史）** 预设 127 单测与两文件 Edge 17 项通过，之后新增背景恢复。全量 656、类型、Lint、前端、Rust fmt 和 24、Python 15、`pnpm.cmd tauri build --no-bundle` 通过。EXE 23,105,538 字节，哈希见报告 02，未实跑。报告 112 对命中范围的说明需区分：普通父层为 Fabric 9 px 方形角点，7 px 为预设编辑态窗口半径。

- **报告 111** `527cb13` 主线 `pnpm.cmd e2e tests/preset-interaction.spec.ts tests/preset-child.spec.ts --workers=1 --reporter=dot --output=.tools/3e-111-check` 9/9。`node .tools/3e-view.mjs after` 最小窗右栏 260px，属性区 259、列表 243、卡片网格 722px 均无横溢出，图片缩放 63px。G 与主线 `node .tools/3e-110-g/probe.mjs` V3 真实编解码、模拟图片解码和文件写入，V2/V3 双向切换只写同版授权，重开后隐藏打码阻断且普通显示命令无效。
- **报告 110** `567222d` 加上轮未提交测试，`pnpm.cmd test tests/preset-edit.test.ts --reporter=dot` 19/20，`1eaeb64` 加 `tests/preset-history.test.ts` 28/28，含窗口 ID 调换。`pnpm.cmd e2e tests/preset-interaction.spec.ts:200 tests/preset-interaction.spec.ts:237 tests/preset-interaction.spec.ts:251 --workers=1 --reporter=dot --output=.tools/3e-110-repro` 修前 0/3，图片缩放宽 22<40、双击打开底层、滚轮结束前无手势。后增测长名，行号已变。更早一次选行不全且宿主中断未计。
- **报告 104** 双 worker `pixels` picker、四份 png 23，单 worker `privacy` 10、`files` project 14（`reopen` 中断无 JSON），双 worker `ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。`node .tools/3d-check.cjs` 15 批 45 文件 324/324，ID 无重复，旧失败批次不计，详见 100–103。自 `7b311bb` 后仅文档。
- **报告 103** 单 worker `menu` layer-context 28，双 worker `masks` phase2-independent、phase2 22（`crop` 中断无 JSON），双 worker `text` phase3-regressions、phase3-text 27。沿用报告 100 核对脚本，33 文件 259/324。
- **报告 102** 沿用报告 100 脚本，逐项补记历史 `export` 三 worker editor 和三份 export 共 28、`import-check` 双 worker import-budget、ink、layer-budget、layer-references、marker、opaque 35、`style-tree` 单 worker layer-style、layer-tree 13。`import` 的第 80 步与 `layer-check` 的折叠重开各超时 30 秒，两批均排除，失败项已由上述通过批次覆盖。`context` 退出 4294967295 无完整结果。合计 28 文件 182/324。
- **报告 101** `7b311bb` `pnpm.cmd tauri build --no-bundle -- -j 3` 首次宿主退出 4294967295，独立重跑通过（默认 release 优化），`src-tauri/target/release/pixel-studio.exe` SHA-256 `53F587ACB05299C6921F92AD5537F3A5687524B736E255935FB5F0E364B98DA4`，未实跑。报告 100 的 Edge 命令：双 worker `recovery` 中断不计，改双 worker `migrate` migration、phase4-recovery 23，单 worker `modes` autosave-modes 23；三 worker `color` adjustments、annotations、collage、color-adjustments 25，`edits` decoration、detail-adjustments、drawing-tools、edit-budget 18。逐项核对 106/324，代码测试与 `7b311bb` 无差异。
- **报告 100** `pnpm.cmd test tests/preset-background.test.ts --reporter=dot` 2/7 → `0b05bef` 7/7，与 `preset-archive`、`preset`、`preset-budget` 共 89/89。F 的 Node 探针 432 组正常背景往返，五组异常均在打包前拒绝。`tests/preset-render.spec.ts:194`、`:224` 及 `preset-canvas` 加远距离平移，`.tools/3d-origin-red` 0/2、`3d-origin-screen-shift` 0/1（最右像素透明），`7b311bb` `.tools/3d-origin-after` 7/7。G Edge `.tools/3d-g/probe.mjs` 与 `.tools/3d-review-g/verify.mjs` 复验 5 角度×6 偏移×4 倍率×2 侧 240 像素、5 亿远窗、9 亿局部偏移、7 档背景稳定性与输出保护通过。中途宿主退出无结果的运行不计。
- `7b311bb` `pnpm.cmd typecheck`、`pnpm.cmd lint`、15 文件 Prettier、`pnpm.cmd test --reporter=dot` 56 文件 600/600、`pnpm.cmd build`（主 JS 903.50 kB，体积提示仍在）、Rust fmt、`cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 24、`python -B scripts/test_smoke_clipboard_windows.py` 15 通过。
- 全量 Edge：本机辅助 `node .tools/3d-batch.cjs list` 生成 `.tools/3d-7b311bb-list.json`，`node .tools/3d-batch.cjs <批次> <并发> <不含扩展名的测试文件名…>` 设置 `PLAYWRIGHT_JSON_OUTPUT_FILE=.tools/3d-7b311bb-<批次>.json` 调用 `pnpm.cmd e2e tests/<文件>.spec.ts … --reporter=dot,json --workers=N --output=.tools/3d-7b311bb-<批次>`。`node .tools/3d-check.cjs` 核 ID、标题、文件、单次通过与 `.last-run.json`。双 worker `presets` 五份 preset 系列共 17/324。脚本仅在本机 `.tools/`，系统禁止运行 PS1，改用 Node。
- **报告 99** `pnpm.cmd e2e tests/preset-render.spec.ts --workers=1 --reporter=dot --output=.tools/3d-99-seam` 只对齐图片裁切仍 3/4，(46,10) Alpha 165。`2f7270c` 图片框与窗口分别对齐设备边缘，改目录 `3d-99-frame` 4/4，四窗小数共边和交点 1× 与 4× 内部 95,625 像素 Alpha 全 255。取色比 1×，两档对照三种背景、父子透明度、裁剪装饰打码和 4× 逐列原图。类型、两文件 ESLint 和 Prettier 通过。
- **报告 98** D `src/export/presetSelection.test.ts` 1/9 → 9/9，含三种格式分范围在分配画布前拦截。主线合跑 `selection` 和该套 15/15，`preset`、`preset-frames`、`preset-layouts` 54/54。`pnpm.cmd e2e tests/preset-canvas.spec.ts tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/3d-canvas-recovery` 2/2。首次重绘后棋盘混合蓝通道 123→124，改为仅预览容差 1；取色与选中 PNG 两角严格为红色、Alpha 128。注入缓冲丢失后预览告警、后续图层、取色与导出中止、释放与重试均通过。十文件格式、局部 ESLint 与类型通过（中间宿主中断和 F 文件编写时的 TS2339 均不计）。
- **报告 97** `574d39f` 与 `6bd2a2a` 间仅文档。沿用 94 清单，`node .tools/3c-94-check.cjs` 逐项核实 13 批 43 文件 317/317。后五批双 worker `text` phase3-regressions、phase3-text 27，`png` picker 与四份 png 23；单 worker `privacy` 10、`reopen` project 14；双 worker `ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。无重复或待测项。
- **报告 96** 同报告 94 命令前缀与双 worker。`export` 无输出退出，重开 `editor-export` editor、export-clipboard、export-formats、export-retry 28；`import` import-budget、ink、layer-budget、layer-references、marker、opaque 35；`layers` layer-context、layer-style、layer-tree 41；`crop` phase2-independent、phase2 22。29 文件累计 225/317。`git diff --exit-code 6bd2a2a HEAD -- src src-tauri scripts tests package.json pnpm-lock.yaml playwright.config.ts` 无差异。
- **报告 95** 同报告 94 的命令和前缀，双 worker `recovery` phase4-recovery、autosave-modes 35，`color` adjustments、annotations、collage、color-adjustments 25，`edits` decoration、detail-adjustments、drawing-tools、edit-budget 18。四 worker `art` 中断无 JSON，已拆成后两批。`node .tools/3c-94-check.cjs`（本机辅助，不入库）按测试 ID、标题、文件、实际 passed、批次与 `.last-run.json` 逐项对照 `3c-94-list.json`，14 文件 99 项无重复。
- **报告 94** F 与主线 `pnpm.cmd test tests/preset-history.test.ts --reporter=dot` 6/8 → `6b55950` 8/8，含超一层拒绝、腾空间后重试、粘贴升版撤销和最后引用释放。`tests/preset-archive.test.ts` 49/55 → `092b9c2` 与复制、历史、预算合跑 86/86。G 的 `check.mjs` 和 `verify.mjs` 复验稀疏数组 15、角度拒绝 16 和接受 10、顶层兼容 12 项，4 MiB 混合粘贴与四类异常隔离均通过。`6bd2a2a` 加两项背景整圈回归。
- `pnpm.cmd typecheck`、`pnpm.cmd lint`、八个相关文件 Prettier、`pnpm.cmd test --reporter=dot` 54 文件 582 → 584/584、`pnpm.cmd build`（主块 900.54 kB，仍有体积提示）、Rust fmt、`cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 24、`python -B scripts/test_smoke_clipboard_windows.py` 15 通过。`092b9c2` 的 `pnpm.cmd tauri build --no-bundle -- -j 3` 后台宿主退出 4294967295，前台默认优化成功，EXE SHA-256 `97F758FDC6C5628AE271FB6608394BA9B1807E48587BD6A21B0F95F02ADDB61F`，未实跑。
- 全量基线 `.tools/3c-94-list.json`（`pnpm.cmd e2e --list --reporter=json`）43 文件 317 项。每批设置 `PLAYWRIGHT_JSON_OUTPUT_FILE=.tools/3c-94-<批次>.json`，`pnpm.cmd e2e tests/<文件>.spec.ts … --reporter=dot,json --workers=N --output=.tools/3c-94-<批次>`。三 worker `storage` 宿主退出，无完整 JSON 不计。双 worker `presets` 含 preset、preset-thumbnails、preset-storage、migration 21/21，迁移含上轮的超时用例。
- **报告 93 · `f10c4fc`** `pnpm.cmd e2e tests/preset-storage.spec.ts --reporter=dot,json --workers=1 --output=.tools/3c-storage-93` 首次 2/3，手写清单的素材键顺序与规范输出不同。改为逐项比清单和原图、手动重存与 Worker 逐字节比对，`3c-storage-93-fixed` 3/3。实际 1 个打包 Worker，清空素材后重开共解码 4 次；V2 草稿记录含 V3 包。拒绝恢复后保留并编辑，时钟前进 11 秒仍为原稿；模拟原生 IPC，拒绝打开后无新解码、授权或写入，重做和撤销后 Ctrl+S 仍写原 V2，文件名和草稿字节一致。类型、单文件 ESLint 和格式通过。
- **G 复核** 128 次复制/粘贴往返，六类失败隔离及紧凑 V1/V2 边界通过。G 和主线 `node .tools/3c-g-review/check.mjs` 在窗口、背景的 `redactions` 或 `points` 加空位，四例打包后仅 `prepareProject` 拒绝。子图 10000×100、裁剪宽 0.00001、±999999990° 的位置误差 0.493273385 px，逆向误差 0.00493273，270° 对照分别约 7.50e-8、7.35e-10。
- **报告 92 · `2c575f4`** 主线 `pnpm.cmd test src/core/copyPresets.test.ts tests/preset-archive.test.ts --reporter=dot` 59/59；`pnpm.cmd typecheck`、三文件 ESLint、Prettier 通过。覆盖同源打码隔离、编号碰撞、整批偏移降级、实际 PNG 字节和 ZIP、旧扩展、循环与错版。此处 Image.decode 为替身，Worker 使用结构化克隆模拟。
- **报告 91 · `489eef2`** `pnpm.cmd test src/project/manifest.test.ts src/project/pack.test.ts tests/project-state.test.ts tests/redaction-budget.test.ts tests/budget-size.test.ts tests/preset.test.ts --reporter=dot` 首跑 78/79，旧断言将 3 当作未知版本，改成 4 并补两例 V2/V3 错配后 81/81。初版类型及主线局部 ESLint 通过。F2 与主线运行 `tests/preset-budget.test.ts` 13/13：模拟 File.size、实际清单和 ZIP 目录，含 64/256/4 MiB、一字节越界、1026 条目和万层。Edge 报告 89 的 JSON 命令改前缀 `.tools/preset-3c-`，单 worker `migration` 10/11，出现重复 createRoot 与重载，错版用例等下载超时；`version-retry` 加 `--grep '2D 错版'` 1/1。未计全量。
- **报告 90 · Edge 314/314** 报告 89 的 JSON 命令，双 worker `phase2` phase2-independent、phase2 22，`history-text` phase3-regressions、phase3-text 27，`png` picker、png-area、png-effects、png-sized、png 23，`privacy-project` privacy、project 24，`ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。逐一核对报告 88–90 共 14 份 `.last-run.json` passed、无失败，8 份逐项清单加六批记录文件名去重前后均 42、与 `tests/*.spec.ts` 一致。`git diff --exit-code ee0abfc -- src src-tauri scripts tests package.json pnpm-lock.yaml playwright.config.ts` 通过。
- **报告 89** 接手 `0792609`，`git diff --stat ee0abfc HEAD` 仅文档。按报告 88 同前缀与命令，`context` 单 worker layer-context 28。另三组原目录只有通过标志，无法确认完整范围，显式跑 `--reporter=dot,json`，`PLAYWRIGHT_JSON_OUTPUT_FILE=.tools/preset-final-<批次>.json`：`editor-export-verified` 双 worker editor、export-clipboard、export-formats、export-retry 28；`import-refs-verified` 三 worker import-budget、ink、layer-budget、layer-references、marker、opaque 35；`style-verified` 单 worker layer-style、layer-tree 13。仅计上述四批，26 文件 200/314。未触碰系统剪贴板。
- **报告 88 · `ee0abfc`** Windows `pnpm.cmd tauri build --no-bundle -- -j 3` 默认优化成功，`src-tauri/target/release/pixel-studio.exe` SHA-256 `321E616A9DFF468860C7E7C7CF7124FA60D4AC98E10FE924C5EE62A483926F14`。默认并发、`-j 1` 和单独 Cargo 编译曾退出 4294967295，不计。未重跑报告 77–79 桌面实测。`pnpm.cmd e2e tests/<文件>.spec.ts … --workers=N --reporter=dot --output=.tools/preset-final-<批次>`：三 worker `art` adjustments、annotations、collage、color-adjustments 25，`edits` decoration、detail-adjustments、drawing-tools、edit-budget 18；单 worker `modes` autosave-modes 23；双 worker `recovery` migration、phase4-recovery 23。含 `geometry` 7 共 96/314。
- **报告 87 · 3B** F 与主线 `pnpm.cmd test tests/preset-layouts.test.ts --reporter=dot` 修前 15/20。22 张 1024×768 及转置，间距 152/160，顶部或左侧封面 3 px/缺失 → 246/243 px；78 张 1080×1920 间距 152，首项最窄 2→20 px、极端比例 18→约 1.542。F 复验 3,280 组首项与 10,709 个可行封面方向及最小容量。极端裁剪仍为五款可装配、五款拒绝。G 复核实际边界去重和调用隔离无阻塞，另提示内部权重溢出，主线分区单测修前 4/5，增加上界检查。补两项候选引用隔离，修后四套专项 59/59。
- `pnpm.cmd typecheck`、`pnpm.cmd lint`、预设文件及模型 Prettier、`pnpm.cmd test --reporter=dot` 50 文件 494/494、`pnpm.cmd build`（主 JS 894.47 kB，仍有体积提示）、Rust fmt、`cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 24、`python -B scripts/test_smoke_clipboard_windows.py` 15 通过。Edge 清单 42 文件 314 项。`pnpm.cmd e2e tests/preset-thumbnails.spec.ts tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/preset-final-geometry` 7/7；六张截图与已看 `preset87-geometry` 按 SHA-256 各自相同，含 22、78 张大间距，手工三组亦同 `preset86-thumbs`。未操作用户剪贴板。
- **报告 86 · `c39e680` 后** G 的三例修前 `pnpm.cmd test tests/preset.test.ts --reporter=dot` 9/12。报告 85 的 Edge 命令改输出 `.tools/preset86-before`，首次取中心色受插值影响；改为同尺度无描边对照 `preset86-controls`，14% 和小数外边距两处 (49,49) 均为白色。修后 `preset86-opening` 1/1，两套 3A 单测 32/32，三文件 ESLint、格式通过。G Node 复验三例和原四项通过。前期 G 5000 个装配样本、15000 点映射最大差 7.68e-9 px。
- **3B 初检** `pnpm.cmd e2e tests/preset-thumbnails.spec.ts --workers=1 --reporter=dot --output=.tools/preset86-thumbs` 4/4，类型通过。查看四份 `layouts-*.png`，横 1920×1080、竖 1081×1921、方 1201² 各 9 组×10 款、动态 1600×1000 四组。各窗从显示边界反推原坐标后与分区相符。百图单排缩小时格线密集。F 内存探针覆盖 10,284 组最小容量、19,258 组单轴不足和 1,206 组非整除及各档间距；未发现整体漏解。接专题修正可选封面和首项质量。
- **报告 85** `6eb28fb` 加六份在途改动：`pnpm.cmd test tests/preset-layouts.test.ts tests/preset.test.ts tests/preset-frames.test.ts src/core/presetPartition.test.ts --reporter=dot` 四套 47/47（模板 14），`pnpm.cmd typecheck`、六文件 Prettier 通过。`pnpm.cmd e2e tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/preset85-inner` 1/1，拆分 `innerZoom: 0.1`、10 px 描边后 (47,47) 仍为原图 RGBA (221,34,68,255)。
- **报告 84 · `69a8ad3`** G 发现小数擦角提前停、极短交叠穿越、图片缩小到 1e-12 后反算漂移、缩到 0.1 后原 10 px 描边覆盖 10 px 图。主线 `tests/preset{,-frames}.test.ts` 先 24/28 再 28/28。Edge `tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/preset84-decoration` 1/1，新增 20×20 区域 RGBA 单通道差 ≤1，原图色块可见；几何改动 ESLint、格式通过。B 分区器单测 4/4，主线三文件合跑 32/32。F `tests/preset-layouts.test.ts` 此时因缺少 `presetLayouts` 无法导入，0 项执行，类型检查 TS2307、TS7006，接整合。
- **报告 83 · `6c4b885`** 临时装配时按 360° 去整圈，原项目数值保持。`pnpm.cmd test tests/preset.test.ts tests/preset-frames.test.ts` 24/24，报告 82 同一 Edge 命令改用 `.tools/preset83-angle`，1/1。保留原三种角度和缩放，再单测 999999990°、8×，共 12 个点；负角度和原图未改由 Vitest 覆盖。改动文件 ESLint 与 Prettier 通过。
- **报告 82** `pnpm.cmd e2e tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/preset82-angle`，加入合法角度 999999990° 和 8× 内容缩放后，Edge 0/1，最大误差 0.0000021113555529241154 px。`bounds.rotation` 先取余，原图框偏移和 Fabric 使用未取余角度。
- **报告 81 · `23071fd`** 先写用例时 `presetFrames` 与 `preset` 模块尚未创建，两份套件均导入失败、0 项执行。整合后 `pnpm.cmd test tests/preset.test.ts tests/preset-frames.test.ts` 主线与 F 各 23/23，`pnpm.cmd test --reporter=dot` 48 文件 458 项通过。类型、Lint、Prettier 通过。`pnpm.cmd build` 首次退出 4294967295 不计，复跑成功，主 JS 894.47 kB 体积提示。
- **Edge** `pnpm.cmd e2e tests/preset.spec.ts --workers=1 --reporter=dot --output=.tools/preset81-format` 1/1。独立渲染页，对照 `sourceToLocal` 和 `localToScene` 三角度九个原图点，误差小于 1e-6。使用父级和缩窄窗口裁切普通图片 `drawProject`，与拆分后 `renderPng` 解码结果比对：112×192 个可见像素全部一致，含纯色打码，窗外恢复显示，编辑器状态引用未变。此项验证几何与既有绘制，未操作预设 UI。`pnpm.cmd e2e --list` 41 文件 308 项；原 307 项沿用报告 74–76，不能算作本轮重跑。
- **F 独立探针** Windows x64、Node 24.18.0 内存加载 TS。10×10 窗口，各 96×72、间距 8，图片 160×90。预热 1000 次后从同一草案反复 `editPresetWindow`，目标 `i%100`，移动及八柄 `i%9`，位移 `((i*73+13)%4093-2046)/4` 和 `((i*151+29)%4091-2045)/4`。一万次共 57.1306 ms，计时外检查零非法结果，原草案、邻窗和背景稳定。仅供本机纯几何参考，未计入绘制和界面耗时。

## §12.2 与 §12.3 · 2026-12-29

- **报告 79 · Windows 原生保存** `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe` 不加选项。系统保存窗口实际写出 `area`（120×100 留边）和 `selection`（240×160，2×）的 PNG、JPEG、WebP，六份均从磁盘读回并解码，尺寸及抽样像素通过。PNG 精确比 RGBA；JPEG 白底、WebP 透明度，质量 94，RGB 单通道误差 ≤8、Alpha 精确相等。选中层和未保存状态保持，画板仍为 1920×1080。完成后再次 `Get-FileHash` 与报告 77 完整值一致。四组共用同一 EXE，未重建。没有在本轮测试系统剪贴板、原生打开对话框、Unix 或大项目耗时。
- **报告 78 · Windows 编辑** 接手 `b8529a5`，对照报告 77 完整 SHA-256 一致，`git diff --exit-code 5e3c27f -- src src-tauri scripts tests package.json pnpm-lock.yaml playwright.config.ts` 通过。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过：隔离 WebView2 合成导入，3840×2160 调色、锐化模糊、装饰、裁剪、打码移动与撤销，隐藏打码时无新请求，解码四份 4K PNG 请求并抽查像素；拼图、指定尺寸、超长文字保护、标注、菜单、折叠、组合剪切历史、V1 草稿恢复后再编辑为 V2、组内样式均通过。此脚本拦截 PNG 写入，实际文件另验。
- **报告 77 · Windows** `5e3c27f` 默认 `pnpm.cmd tauri build --no-bundle` 通过（主 JS 894.47 kB，体积提示），`src-tauri/target/release/pixel-studio.exe` 23,088,230 字节，SHA-256 `8E1E5438B017BB7E79001DC4071C873E406DA52D7A8A9CE71DE8C24EEB662B6C`。`node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --autosave` 通过：A、B 均用真实窗口保存；核对三档、归档字节、原图、撤销和重做。替换 B 后编辑到 X=963、Ctrl+S、撤销到 962，外部文件保持 A 的 961，草稿 962 且未保存。新建不沿用目标。`node scripts/smoke-recovery.mjs src-tauri/target/release/pixel-studio.exe` 通过：独立配置冷启动竞争、再次唤回、强退后同目录恢复、授权隔离、历史和 PNG 像素，模拟保存、清理和销毁失败，确认取消关闭、继续编辑、丢弃后重启。未操作用户剪贴板。
- **报告 76 · Edge 307/307** `5e3c27f` 沿用 `.tools/as74-`：单 worker `phase2a` phase2-independent 13、`phase2b` phase2 9、`history` phase3-regressions 15、`text2` phase3-text 12、`privacy` privacy 10、`files` project `--grep-invert 1C` 5、`tabs` project `--grep 1C` 9；双 worker `png` picker、png-area、png-effects、png-sized、png 23，`ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。`phase2/text/project` 退出 4294967295 已分别拆跑或复跑。核对报告 74–76 的 19 份 `.last-run.json` 均 passed 且无失败，40 个文件与磁盘清单一致；`git diff --exit-code 5e3c27f -- src src-tauri scripts tests package.json pnpm-lock.yaml playwright.config.ts` 通过。
- **报告 75** `5e3c27f` 沿用 `.tools/as74-`。单 worker `editor` editor 9、`context` layer-context 28、`style` layer-style 和 layer-tree 13。双 worker `export` export-clipboard、export-formats 和 export-retry 19；`import` import-budget、ink 和 layer-budget 16；`refs` layer-references、marker 和 opaque 19。`layers` 中断已由 `style/refs` 覆盖。共 24 文件、193 项，系统剪贴板不参与。
- **报告 74** G 提示暂存失败可能早于原文件检查；主线在真实临时文件写部分内容后注入错误，修前 `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1 staging_failure_does_not_mask` 同长度外部改写却返回 `no storage space`。`5e3c27f` 修后 Rust fmt、24/24（含模拟空间不足和权限失败）、类型、Lint、测试格式通过，G 只读复核。Edge `pnpm.cmd e2e --list` 为 40 文件 307 项；按 `pnpm.cmd e2e tests/<文件>.spec.ts … --workers=N --reporter=dot --output=.tools/as74-<批次>`：`modes` 单 worker autosave-modes 23，`recovery` 双 worker phase4-recovery、migration 23，`art` 中断不计，`art1` 三 worker adjustments、annotations、collage、color-adjustments 25，`art2` 双 worker decoration、detail-adjustments、drawing-tools、edit-budget 18。累计 89/307。
- **报告 73** F 与主线在 `451d594` 用 `pnpm.cmd exec vitest run tests/autosave-close.test.ts` 复现 11/12，旧记录变 V2 且时间改变。`75608eb` F 独立复验 14/14；主线 `pnpm.cmd test --reporter=dot` 46 文件 435/435，`pnpm.cmd typecheck`、`pnpm.cmd lint`、两文件格式、`pnpm.cmd build`（主 JS 894.47 kB，体积提示）、Rust fmt 和报告 71 的离线 Rust 23、Python 模拟 15 通过。并跑 3 文件单测、类型、Lint 曾退出 4294967295，不计，后续单跑成功。
- **报告 72** `0eab3a7` 和当时的 `tests/autosave-close.test.ts`：`pnpm.cmd test src/project/autosave.test.ts src/project/draftStorage.test.ts src/native/project.test.ts src/native/index.test.ts tests/project-state.test.ts tests/autosave-boundaries.test.ts tests/autosave-close.test.ts --reporter=dot` 92/92。`pnpm.cmd typecheck`、`pnpm.cmd lint`、18 份改动 Prettier、`2125469` 的 `smoke-webview`、`smoke-windows`、`smoke-recovery` 三脚本 `node --check` 通过。`pnpm.cmd e2e --list` 40 文件 305 项；`pnpm.cmd e2e tests/autosave-modes.spec.ts --workers=1 --reporter=dot --output=.tools/as72-modes` 21/21，包含撤销、Ctrl+S 等待、切档后迟到冲突，真实 IndexedDB 与模拟桌面命令。
- **报告 71 · 在途** `bcf5433` 后，Rust fmt 与 `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 23/23，含移走、冲突、放回原件、旧授权仍失效、重新打开才可写。`pnpm.cmd test src/native/project.test.ts tests/project-state.test.ts --reporter=dot` 17/17；`python -B scripts/test_smoke_clipboard_windows.py` 15 项通过。沿用报告 70 的 Edge 命令，改 `--grep 手动写入发现外部替换`，`as70-manual` 宿主中断不计，`as70-manual2` 1/1。`--grep 原生冲突迟到` 在自动回调接线前 `as70-late-before` 0/2（首例有 Vite 热更新提示，仅供定位）。新增切档后 `--list` 40 文件 305 项。
- **报告 70 · 修前** `9d1068f` 加三份在途补测，`pnpm.cmd e2e --list` 40 文件 302 项。`pnpm.cmd e2e tests/autosave-modes.spec.ts --grep '写入发现外部替换' --workers=1 --reporter=dot --output=.tools/as70-conflict-before` 0/2。自动写与手动写均能看到冲突提示，但撤销到宽 320 后顶栏「未保存」消失。
- **报告 69 · 修后** 前端 `8d9f4ad`：`pnpm.cmd typecheck`、`pnpm.cmd lint`、九文件 Prettier、`pnpm.cmd test --reporter=dot` 45 文件 416/416、`pnpm.cmd build`（主 JS 892.53 kB，体积提示）。V1 首次编辑后断言曾在旧事务可见时过早解析，改为等记录版本 2 再解包。Edge `pnpm.cmd e2e tests/<文件>.spec.ts … --workers=N --reporter=dot --output=.tools/as-final-<批次>` 清单 40 文件 300 项。`draft` 退出 4294967295 不计；拆单 worker `modes` autosave-modes 16、`recovery` phase4-recovery 12；三 worker `art` adjustments、annotations、collage、color-adjustments 25，`edits` decoration、detail-adjustments、drawing-tools、edit-budget 18，共 71 项。原生 `c0390f0`：Rust fmt、`cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 22/22、`pnpm.cmd tauri build --no-bundle` 默认优化成功。报告 68 的 `--autosave` 重跑通过，外部将 B 换为另一包，移动至 963 后自动写及 Ctrl+S 均拦截，草稿保留 963 与原图，磁盘外部版本未变，新建后只写草稿。
- **报告 68 · 修前** `aec85df` 默认 `pnpm.cmd tauri build --no-bundle` 通过，主 JS 891.99 kB（体积提示）。`a6d27f5` 的 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --autosave` 在隔离目录通过原生另存和自动写，解包 V2，对照原 PNG 字节、X 960→961→962、撤销到 961、另存 B、重做到 962、A 保持、新建后两文件均不变。系统窗口只允许固定新文件名，未用系统剪贴板。G 提出同名替换，扩测后实盘报 `Overwrote an external replacement`。`pnpm.cmd exec vitest run tests/autosave-boundaries.test.ts` F2 与主线均 2/6，失败项为配额拒绝后撤销误删、切换项目清理失败后误报、恢复后切档重写、V1 关闭失败回滚后重写；迟到的提交和切仅草稿通过。`pnpm.cmd e2e tests/autosave-modes.spec.ts --grep '恢复 V1 草稿后' --workers=1 --reporter=dot --output=.tools/as-v1-before` 0/1，未编辑就启动 Worker。
- `b39bec9` 新增写入及关闭测试，修前 `pnpm.cmd test src/project/autosave.test.ts src/native/index.test.ts --reporter=dot` 32/38。`aec85df` 上一轮相同五文件 70/70，`pnpm.cmd typecheck`、`pnpm.cmd lint`、`pnpm.cmd test --reporter=dot` 44 文件 408/408、`pnpm.cmd build`（主 JS 891.99 kB，有体积提示）、Rust fmt 和 `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml -j 1` 17 项通过。`pnpm.cmd e2e tests/autosave-modes.spec.ts --workers=1 --reporter=dot --output=.tools/autosave-15` 15/15（先期 14 项不重复计入），真实 Worker、IndexedDB 与模拟 IPC；含在途撤销、重做、关闭模式、打开、新建、取消与失败另存、手动写串行、V1 和恢复授权隔离、带原图的两份归档逐字节对比。尚未验证桌面实际写入。
- `7d16faa` 在旧版 `169d923` 确认两进程各有主窗口。`6a358b7` 修后 Rust fmt、`cargo test --offline --manifest-path src-tauri/Cargo.toml -j 2` 12/12。默认构建及并跑测试数次 `4294967295` 不计，先单独 Cargo 再 `pnpm.cmd tauri build --no-bundle -- -j 1 --config 'profile.release.package.pixel-studio.opt-level=1'` 成功，仓库构建配置未降级。`node scripts/smoke-recovery.mjs src-tauri/target/release/pixel-studio.exe` 完整通过：独立目录同时冷启动两进程只留一窗，原窗口仍最小化；同目录重启唤回，核验原 HWND 所属 PID、亮度、未保存标志、草稿时间和撤销重做。强退后恢复、关闭取消与两种失败、正常退出后重启通过。`.MainWindowHandle` 在最小化后会变化，脚本固定初始句柄并复核 PID。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 另过 4K、图层和草稿。未验证系统允许抢前台或原生模态框聚焦。
- §12.3 A/F 在旧实现跑 `pnpm.cmd test src/project/autosave.test.ts src/project/draftStorage.test.ts src/native/project.test.ts src/native/index.test.ts tests/project-state.test.ts --reporter=dot` 61/61。F 新增 `tests/autosave-modes.spec.ts` 8 例，主线 `--grep 默认仅保存 --timeout=8000` 在旧版找不到自动保存设置，修前 0/1。

## 2.0 阶段 2 · 2026-12-29

- **2G/2H 桌面验收** 应用 `169d923`，记录 `a9ce415`。`pnpm.cmd tauri build --no-bundle` 通过，主 JS 886.76 kB（体积提示），生成 `src-tauri/target/release/pixel-studio.exe`。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 隔离 WebView2 通过。画布和列表菜单分别置底、置顶序号。V1 草稿原样恢复，组移动后自动保存 V2。画布进入三层组的图片成员，透明度 100%→60%；列表复制样式确认图片有七项、清空后仅选透明度，返回整组粘贴，三层均为 60%；两次撤销依次恢复仅首层变化、原始三个图层。每步轮询真实 Worker 写入的清单并比较完整内容。另验 4K 调整、装饰、重叠裁剪柄、遮挡移动及隐藏阻断与 4 张 PNG 像素、拼图、1920×1080 输出、文字超限与撤销、画笔、删除回选、折叠及整组合成剪切粘贴。未访问系统剪贴板或原生保存对话框，未测试安装包。构建后复核代码、用例、脚本与 `169d923` 一致。
- **2G/2H Edge 全量 284/284** `169d923`，`.tools/2gh-final-` 三 worker `5png` picker、png-area、png-effects、png-sized、png 23；单 worker `5privacy` privacy 10。`6project` 中断，单 worker project 用 `--grep-invert 1C` 在 `6files` 5 项、`--grep 1C` 在 `6tabs` 9 项。双 worker `6ui` sampler、text-placement、tone-composite、tooltip、transform-budget 18。逐批汇总 `4a/3ctx/3style/1a/1b/2editor/2export/2b/3layers/4migration/4reg/4text/4draft/5png/5privacy/6files/6tabs/6ui`，18 份 `.last-run.json` 均为 passed，按 `pnpm.cmd e2e --list` 校对 39 文件、284 项，项目文件两批互补。`git diff --exit-code 169d923 -- src src-tauri tests scripts package.json pnpm-lock.yaml` 通过。
- **2G/2H 全量 219/284** `169d923`，`.tools/2gh-final-` 双 worker `3layers` layer-budget、layer-references、marker、opaque 22；`4b` 和 `4c` 退出 4294967295 不计，拆为单 worker：`4migration` migration 11、`4reg` phase3-regressions 15、`4text` phase3-text 12、`4draft` phase4-recovery 12。新增 72 项全部通过。
- **2G/2H 全量 147/284** `169d923`，沿用 `.tools/2gh-final-`。三 worker `1a` adjustments、annotations、collage、color-adjustments 25，`1b` decoration、detail-adjustments、drawing-tools、edit-budget 18。`2a` 三 worker 16/17，editor:232 Ctrl+I 等待 filechooser 30 s 超时，整批不计。单 worker `2editor` editor 9，另 `--grep 'busy import blocks' --repeat-each=3` 在 `.tools/2gh-repeat-import` 3/3（额外复验不计总数），原因未定。双 worker `2export` export-clipboard、export-formats、export-retry 19，`2b` import-budget、ink 13。累计 8 个完整批次，19 文件。
- **2G/2H 修后** `ca4918c` 之后：前次两组 grep 以 `|` 合并，双 worker `.tools/2gh-guard-fix` 7/7。独立 F/C 初次使用旧记录暂定名 `layer-commands.test.ts` 无此文件，改 `pnpm.cmd exec vitest run tests/layer-style.test.ts src/canvas/contextMenu.test.ts --reporter=dot` 17/17；模拟 React 状态和素材，默认值与自定义各 128 组勾选，含空选、锁定批处理、跨类只传透明度，256/256。主线类型、Lint、10 文件 Prettier、Vitest 44 文件 399/399 和 `pnpm.cmd build` 通过，主 JS 886.76 kB，有体积提示。
- **2G/2H 全量起点** `pnpm.cmd e2e --list` 39 文件 284 项。统一 `pnpm.cmd e2e tests/<文件>.spec.ts … --workers=2 --reporter=dot --output=.tools/2gh-final-<后缀>`，Edge 前台逐批，仅计完整结果。`4a` phase2-independent、phase2 22/22，另笔丢失捕获显式构造 PointerEvent（此后仅该构造语句换行）；`3menu` 中断，拆跑 `3ctx` layer-context 单 worker 28/28、`3style` layer-style、layer-tree 13/13。共 63 项。
- **2G/2H 追加复核** `598b7cf`：`pnpm.cmd test --reporter=dot` 44 文件 399/399，`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml` 11 项、`python -B scripts/test_smoke_clipboard_windows.py` 15 项、`node --check scripts/smoke-windows.mjs` 通过。`layer-context`、`layer-style` 双 worker `.tools/2gh-menus` 27/27。F/C 指出顶栏删除及列表交叠，G/B 指出另五条。主线 `pnpm.cmd e2e tests/layer-context.spec.ts tests/phase2-independent.spec.ts --grep '截断|输入直径|框选中按|列表拖动时|rotated crop keeps|Ctrl\+Alt inner' --workers=2 --reporter=dot --output=.tools/2gh-guard-red` 0/6；仅 `layer-context` 单 worker `--grep 编辑菜单按右键` 在 `.tools/2gh-edit-red` 0/1。实测误删、误排、两次 X 均仍为 120、裁剪宽 320 应为 64、内部偏移 0 应为 12.5。
- **2G/2H 复核二** `91699ac` 后 6 份在途文件，已核对 `.tools/2gh-review-before` 七项失败目录与 `.last-run.json`。本轮 `pnpm.cmd e2e tests/layer-context.spec.ts -g '右键划过|按 Esc 后可|空手移动|拖动期间' --output=.tools/2gh-takeover` Edge 8/8。主鼠标真实操作，副笔、取消及失焦用派发事件。`pnpm.cmd typecheck`、`pnpm.cmd lint`、六文件 `pnpm.cmd exec prettier --check` 通过。`pnpm.cmd e2e --list` 为 39 文件 279 项。
- **2G/2H 复核一** F 用 Node 内存验证 38,880 次普通命令、4,608 次子层命令、1,016 组样式（全部 127 个非空字段组合）及 24 次组内操作；主线 `cbad4ed` 后用 `layer-style.test.ts` 新增三例均复现。笔迹尺寸沿用渲染器的非负跨度，归一化标注保留目标扩展，菜单与核心共用 `canEditGroupMember`。`layer-context.spec.ts` 新增小窗平移和拖动换选，`.tools/2gh-scope-before`、`2gh-pointer-before` 各 0/1，修后同文件 `--grep '2G.[画小]' --workers=1 --reporter=dot --output=.tools/2gh-pointer-after` 3/3（真实鼠标配合合成副指针）。上批相同三文件单测 36/36，类型检查首次并发中断，单跑与 Lint 通过。`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml` 11/11、`python -B scripts/test_smoke_clipboard_windows.py` 15/15，原生和 Python 未改。
- **2G/2H 续接** `3274b8e` 加 23 个在途文件。`pnpm.cmd typecheck`、`pnpm.cmd lint`、`node --check scripts/smoke-windows.mjs` 通过。`pnpm.cmd test tests/layer-style.test.ts src/canvas/contextMenu.test.ts src/canvas/redactionGeometry.test.ts --reporter=dot` 32/32。`pnpm.cmd e2e tests/layer-context.spec.ts tests/layer-style.spec.ts --workers=2 --reporter=dot --output=.tools/2gh-first --max-failures=2` 18/18，含分段选择、画布空隙、重叠遮挡像素、锁定、输入焦点、同 ID 重开与 4 MiB 整批拒绝。随后仅对三份代码运行 Prettier。
- **2F 最终** `922390b`，`.tools/2f-qa-5c` privacy 10 项、`6p` project 14 项（单 worker），`6ui` sampler、text-placement、tone-composite、tooltip、transform-budget 双 worker 18 项。13 份 `.last-run.json` 均 passed，对照 `pnpm.cmd e2e --list` 37 文件 252/252。`pnpm.cmd test --reporter=dot` 42 文件 382/382，`pnpm.cmd build`、Rust fmt 和 `cargo test --locked --manifest-path src-tauri/Cargo.toml` 11/11、`python -B scripts/test_smoke_clipboard_windows.py` 模拟 15/15、`pnpm.cmd tauri build --no-bundle` 通过（主 JS 867.80 kB 体积提示）。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 首次宿主中断，整轮重跑通过。独立 WebView2 验证折叠后遮挡像素、拖动展开、组合键盘开合后 ID 顺序与选择、2E 的 4K 像素与 V1 草稿恢复及 V2 自动保存。未使用系统剪贴板或原生文件窗口。
- **2F 中段** `922390b`，`.tools/2f-qa-` 完整结果：`3tree` layer-tree 9 项（单 worker），`3b` layer-budget、layer-references、marker、opaque 22 项，`3c` migration、phase2-independent 24 项，`4a` phase2、phase3-regressions 24 项，`4b` phase3-text、phase4-recovery 24 项，`5a` picker、png-area 12 项，`5b` png-effects、png-sized、png 11 项。其他均双 worker，`3a/4/5p` 中断未计。
- **2F 独立复核** F 以 Node 内存穷举 13,120 组层序与折叠、React + 模拟 DOM 21 个断言及 12 次拖排落点，发现单成员文字组意外展开。G 静态发现展开标题下沿指示线错误、部分选中后 Ctrl 点段首清空选择及缺少滚动跟随。主线 `bfca354` 加两例 `--grep '2F.[展编]'` 修前 0/2，修后 2/2（`.tools/2f-review-red`、`-fix`），`layer-tree --grep 单成员` 1/1（`.tools/2f-singleton2`），类型、Lint 通过。修后统一 `.tools/2f-qa-<后缀>`：`1` 为 `--workers=3 --shard=1/6` 43 项。第 2 片宿主中断；用 2 workers 按文件拆跑，`2a` editor、export-clipboard、export-formats 17 项，`2b` export-retry、import-budget、ink 24 项。均通过。
- **2F 续接** `0430c38` 加三份补测。`node --check scripts/smoke-windows.mjs` 通过。`pnpm.cmd e2e tests/layer-tree.spec.ts tests/phase3-regressions.spec.ts --grep '窄栏长名称|2F 双击折叠|空选时收起' --workers=1 --reporter=line --output=.tools/2f-extra` 3/3。`pnpm.cmd e2e --list` 37 文件 249 项。首片中断 `4294967295` 不计，按 `pnpm.cmd e2e tests/<文件>.spec.ts … --workers=2 --reporter=dot --output=.tools/2f-final-<后缀>` 分批。`1a` adjustments、annotations、collage、color-adjustments 25/25，`1b` decoration、detail-adjustments、drawing-tools、edit-budget 18/18。
- **2F 首批** 基线 `89600b6` 加本批改动。A `pnpm.cmd test tests/layer-tree.test.ts --reporter=dot` 6/6，含 10,000 层交错分段的派生结果。主线首次并发类型、Lint、双 worker Edge 退出 `4294967295`，全部不计。分别执行 `pnpm.cmd typecheck`、`pnpm.cmd lint`、`pnpm.cmd test --reporter=dot` 42 文件 382/382 通过。`pnpm.cmd e2e tests/privacy.spec.ts tests/migration.spec.ts --grep 2F --workers=1 --reporter=line --output=.tools/2f-follow-1` 2/2，`pnpm.cmd e2e tests/layer-tree.spec.ts --workers=1 --reporter=line --output=.tools/2f-tree-1` 6/6。覆盖旧图折叠后另存、只展开目标子层祖先、新笔跟随、折叠删除撤销、同 ID 重开、分段选择、Space/Enter、隐藏风险和上下半行拖排。
- **2E 桌面验收** 应用 `312e95b`，脚本 `9809940`。`pnpm.cmd tauri build --no-bundle` 成功（主 JS 863.24 kB，体积提示），`node --check scripts/smoke-windows.mjs`、`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过。WebView2 使用独立配置，截取原生保存请求中的 PNG 并解码。3840×2160 中心及右 80 px：右移后为原色 `#804020` / 纯色 `#111111`，撤销移动后相反；隐藏时 Ctrl+E 有提示且输出总数仍为 2，撤销隐藏后为纯色 / 原色，撤销绘制后均为原色。4 次均不透明。另验 1920×1080、4K 调色与装饰、裁剪、拼图、文字超限与分步撤销、画笔与序号、删除回选、三层组合合成剪贴及历史、V1 原样恢复和移动后 Worker 写 V2。无系统剪贴板、无原生文件对话框写入。
- **2E 全量完成** `312e95b`：第 6 片 `sampler`、`text-placement`、`tone-composite`、`tooltip`、`transform-budget` 双 worker，`6ui` 18/18；`project` 单文件 `6project` 中断，按 `--grep-invert 1C` 与 `--grep 1C` 单 worker 重跑，`6files` 5/5，`6tabs` 9/9。16 份 `.last-run.json` 均 passed，六片 43+41+45+34+44+32=239，与 36 文件清单相符。`git diff --exit-code 312e95b -- src src-tauri tests scripts package.json pnpm-lock.yaml` 通过。
- **2E 全量 4、5 片**：按 `--list --workers=2 --shard=N/6` 拆分。第 4 片 `4a` 为 `phase2` 与 `phase3-regressions` 共 22，`4b` 为 `phase3-text` 12。第 5 片 `5a` 和 `5privacy` 宿主中断不计。`phase4-recovery` 按 `--grep` 及 `--grep-invert` 同一表达式 `a Worker|keeping a valid|cancelled and invalid|a new draft|a stalled startup|storage access` 拆为 `5r1` 和 `5r2` 各 6，`5p` 为 `picker`、`png-area`、`png-effects`、`png-sized`、`png` 共 23，`privacy` 按 `--grep 2E` 和 `--grep-invert 2E` 拆为 `5new` 5 和 `5old` 4。单文件 1 worker，其他 2 workers，结果目录 `.tools/2e-final-<后缀>`。34+44 项全通过，累计 207/239。
- **2E 全量 2、3 片**：第 2 片 41/41；第 3 片整片及 `3b` 退出 `4294967295`，按同一 `--list` 分文件。`layer-budget`、`layer-references`、`marker`、`opaque` 为 `3a` 22/22；`migration --grep 2E --workers=1` 为 `3c` 6/6，`migration`、`phase2-independent --grep-invert 2E` 为 `3d` 17/17，其他均 2 workers，统一 `--reporter=dot --output=.tools/2e-final-<后缀>`。累计 129/239。
- **2E 整合** `312e95b`：`pnpm.cmd typecheck`、`lint`、`test --reporter=dot` 41 文件 376 项、`build` 主 JS 863.24 kB（体积提示）通过。`pnpm.cmd e2e tests/privacy.spec.ts tests/migration.spec.ts --grep 2E --workers=2 --reporter=dot --output=.tools/2e-guard-final` 11/11，包括真实指针拖动配合合成副指针取消、按钮 click 和键盘、输入笔宽后直接绘制及拖动、重叠组内下层副本优先、剪切后缩放回贴。`pnpm.cmd e2e --list` 共 36 文件 239 项。最终 `pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/2e-final-N` 前台串行。首片 `4294967295` 按同分片 `--list` 改用 `pnpm.cmd e2e tests/<文件>.spec.ts … --workers=2 --reporter=dot --output=.tools/2e-final-1<后缀>`：`adjustments`、`annotations`、`collage`、`color-adjustments` 25 项（a），`decoration`、`detail-adjustments`、`drawing-tools`、`edit-budget` 18 项（b），43/43。
- **2E 边缘与回贴**：`pnpm.cmd test --reporter=dot` 贴边角和四方向 800×200 补测后 375 项，处理 F 两处问题后 41 文件 376 项。`pnpm.cmd e2e tests/migration.spec.ts --grep 剪切组内 --workers=1 --reporter=dot --output=.tools/2e-group-zoom` 1/1（合成纯文本引用、实际缩放、下载 PNG 逐像素和分步撤销）。`typecheck`、`lint`、`build`（862.60 kB 提示）、`node --check scripts/smoke-windows.mjs`、`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml` 11 项和 `python -B scripts/test_smoke_clipboard_windows.py` 15 项通过。F 六文件 58 项、1,280 组位移和 256 种显隐锁定组合；G 模拟 App/TopBar、DOM 和手势发现顶栏可输出拖动前位置、副指针取消和焦点问题。修前 `--list` 238 项、`.tools/2e-qa-1` 43/43，修后另计。
- **2E 续接** `794e902` 加工作区：`pnpm.cmd typecheck`、`pnpm.cmd lint` 通过。`pnpm.cmd e2e tests/privacy.spec.ts tests/migration.spec.ts --grep 2E --workers=1 --reporter=dot --output=.tools/2e-resume-guard` 9/9（含拖动中 Ctrl+E 和 Delete、组内复制排序重开、隐藏锁定草稿、10,000 层分页）。`pnpm.cmd test tests/privacy-state.test.ts tests/redaction-budget.test.ts src/native/redactionClipboard.test.ts src/native/redactionCut.test.ts src/canvas/redactionGeometry.test.ts --reporter=dot` 46/47，仅粗笔贴边收缩的固定角失败。
- **2E 手势与复核** `cb9ed5c` 后工作区：`pnpm.cmd test tests/redaction-budget.test.ts src/native/redactionClipboard.test.ts --reporter=dot` 17/19，补显式标记、首次锁定 49 字节及未标记旧字段后 21/21。`typecheck`、`lint` 通过。`pnpm.cmd e2e tests/privacy.spec.ts --grep 2E --workers=1 --reporter=dot --output=.tools/2e-gestures` 初版 3/3，新增 `--grep 拖动遮挡` 在 `.tools/2e-guard-red` 0/1，收到 2 次下载。`privacy-state.test.ts` 3/4，子层 toggle 仍选来源。F 使用内存探针核实 384 组位移、30 组标记与首次及后续锁定字节，聚焦 106 项通过；G 内存复核 48 组变换、快捷键和细笔迹边界。均未操作系统剪贴板。
- **2E 接手** `45fc470` 加工作区：`pnpm.cmd typecheck`、`pnpm.cmd e2e tests/migration.spec.ts --grep 2E --workers=1 --reporter=line --output=.tools/2e-resume2` 2/2，通过旧图像素和同 ID 子层独立移动、删除、撤销。`.tools/2e-resume` 退出 4294967295 未计。
- **2E 修前**：`pnpm.cmd e2e tests/migration.spec.ts --grep 2E --workers=1 --reporter=line --output=.tools/2e-red` 1/2。旧图变换、撤销重做和另存重开逐像素相同，`[data-source-id=a][data-redaction=r]` 缺失。此前 `.tools/2e-before` 中断未计。
- **2D 最终桌面** `58091e8`：`pnpm.cmd tauri build --no-bundle` 成功，主 JS 843.27 kB，有体积提示。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 隔离 WebView2 通过。复验 4K 调色、锐化模糊、装饰、裁剪、拼图、1920×1080 PNG 尺寸、文字超限与输入撤销、画笔序号、删除回选、三层组合合成剪切粘贴和历史。新增验证：从 Worker 写入的 V2 草稿核对三层 ID，在隔离库写入对应 V1 包与外层记录，重载恢复后核对原始 Blob 字节、记录版本、组合、顺序和无撤销；整组右移 1 px 后读取自动保存，记录、清单及文档三者均为 V2，图层只改变 X，素材清单相同。本轮桌面输出检查的是发往原生的尺寸，未通过系统文件对话框保存或读写系统剪贴板；像素对照和项目下载由 Edge 完成。
- **2D 全量** `58091e8`：`pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/2d-qa-N` 前台逐片。前五片 43/43、35/35、45/45、34/34、34/34。第 6 片 `4294967295`，按 `--list --workers=2 --shard=6/6` 分文件，`pnpm.cmd e2e tests/<文件>.spec.ts … --workers=N --reporter=dot --output=.tools/2d-qa-6-<后缀>`：`png`、`privacy`、`sampler`、`tone-composite` 共 8（2 workers，`pixels`），`project` 14（1 worker，`project`），`text-placement`、`tooltip`、`transform-budget` 共 15（2 workers，`ui`）。核对 8 份 `.last-run.json` 都为 passed，36 文件 228/228，仅计完整运行。`node --check scripts/smoke-windows.mjs` 通过。
- **2D 修复**：`0e45722` 后 `pnpm.cmd test src/project/pack.test.ts src/project/draftStorage.test.ts tests/budget-size.test.ts --reporter=dot` 48/57，`pnpm.cmd e2e tests/import-budget.spec.ts --grep 2D --workers=1 --reporter=dot --output=.tools/2d-save-before` 0/1，无引用素材 URL 仍有 1 个。修复后 `pnpm.cmd e2e tests/migration.spec.ts tests/import-budget.spec.ts --workers=2 --reporter=dot --output=.tools/2d-fix` 11/11。验证 V1 ZIP、旧记录原样恢复、编辑后 Worker 写 V2、跨窗口逐像素、错版/悬挂引用/规范化超限拒绝与撤销重做。使用合成窗口快捷键和模拟下载失败验证 URL 归零。`pnpm.cmd typecheck`、`lint`（两者首次并发中断，复跑通过）、`test --reporter=dot` 37 文件 327/327、`build`（843.27 kB 有提示）通过。`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml` 11 项、`python -B scripts/test_smoke_clipboard_windows.py` 模拟 15 项通过。清单采用实际 4 MiB ZIP，256 MiB 采用文件尺寸替身。`pnpm.cmd e2e --list` 共 36 文件 228 项。
- **2D 修前** `0c03fba`：主线六文件单测 76/76、类型与 Lint 通过。`pnpm.cmd e2e tests/migration.spec.ts --workers=1 --reporter=line --output=.tools/2d-before2` 3/4，V2 规范化后超 4 MiB 仍显示「项目已打开」。首次 `.tools/2d-before` 中断未计。F 五文件 56/56，内存验证 225 组版本和清单恰满、超 1 字节；G 模拟解码、IndexedDB、React 和原生失败验证关闭失败回滚、保存后素材释放与四组草稿版本，见[报告 30](../速读报告/2026-12-29-30-迁移边界复现.md)。
- **2C 最终桌面**：应用 `fa857e9`，`pnpm.cmd tauri build --no-bundle` 成功（主 JS 842.72 kB，有大小提示）。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 使用独立配置，WebView2 通过 4K 导入调色、锐化模糊、装饰、重叠裁剪柄、拼图、1920×1080 PNG、超长文字拒绝及原选区替换、落点与输入分步撤销、画笔序号切换、删除回选。新增三层组合剪切至空板，纯文本引用粘贴后三个新 ID 与原 ID 无重叠，重选单行命中整组，两次撤销和重做还原各自 ID 与顺序。剪贴板为合成事件，PNG 检查发往原生的尺寸，未写系统剪贴板或实际落盘。原生与 Python 未改，沿用下方报告 21 的结果。
- **2C 第 5、6 片及总数**：第 5 片 34/34。第 6 片退出 `4294967295`，不计部分输出。按 `pnpm.cmd e2e tests/<文件>.spec.ts … --workers=N --reporter=dot --output=.tools/2c-qa-6-<后缀>` 拆跑：`png`、`privacy`、`sampler`、`tone-composite` 8 项（2 workers，`pixels`），`project` 14 项（1 worker，`project`），`text-placement`、`tooltip`、`transform-budget` 15 项（2 workers，`ui`）。核对本轮 10 份 `.last-run.json` 均为 passed，六片合计 43+34+41+34+34+37=223，覆盖 35 文件。未计旧的字母后缀目录和两次中断的输出。
- **2C 第 3、4 片**：第 3 片 41/41。第 4 片退出 `4294967295`，不计部分输出。`pnpm.cmd e2e tests/<文件>.spec.ts --workers=1 --reporter=dot --output=.tools/2c-qa-4-<后缀>`，`phase2` 9、`phase3-regressions` 13、`phase3-text` 12 全过，后缀依次 `phase2`、`regressions`、`text`。
- **2C 全量**：`fa857e9`，`pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/2c-qa-N` 前台逐片。第 1、2 片 43/43、34/34，含调整、绘制、拼图、超限保护、编辑器、导出重试与导入预算。
- **2C 指针边界**：`6343f9f` 上 `pnpm.cmd e2e tests/layer-references.spec.ts tests/phase3-regressions.spec.ts --grep '[隙触]' --workers=2 --reporter=dot --output=.tools/2c-pointer-red` 0/2（隐藏层误删、触摸柄只选成员）。修后 `--grep 2C`、`.tools/2c-pointer-fix` 12/12，含 Edge CDP 触摸旋转柄中心右偏 8 CSS px、再转整组和两步撤销。类型、Lint、Vitest 312、前端构建 842.72 kB 通过。最终 `--list` 35 文件 223 项，`--workers=2 --shard=N/6` 六片各 43/34/41/34/34/37 项。
- **2C 修后**：`pnpm.cmd e2e tests/phase3-regressions.spec.ts tests/import-budget.spec.ts tests/layer-references.spec.ts --grep 2C --workers=2 --reporter=dot --output=.tools/2c-resume-fix` 12/13；报告 22 的七例均过。另一个输入中拖图场景，创建新 URL 前仍有 1 个旧 URL，测试中 `Window` 断言另报 TS2352。结算并回收提前至解码前、调整测试类型后，`pnpm.cmd e2e tests/import-budget.spec.ts --workers=1 --reporter=dot --output=.tools/2c-drop-fix` 6/6，含两次撤销。`pnpm.cmd typecheck`、`lint`、`test --reporter=dot` 36 文件 312、`build`（842.64 kB 大小提示）、`node --check scripts/smoke-windows.mjs` 通过。`pnpm.cmd e2e --list` 共 35 文件 221 项；全量用 `pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/2c-qa-N` 前台逐片。
- **2C 独立复核**：修前 `pnpm.cmd test --reporter=dot` 36 文件 303 项、类型、Lint、构建（841.33 kB）、Rust fmt 与 `cargo test --locked --manifest-path src-tauri/Cargo.toml` 11 项、`python -B scripts/test_smoke_clipboard_windows.py` 模拟 15 项通过。Edge 原 213 项第 1 片中断，未计。新增 `layer-references` 用 `--grep '2C.[列拖]'` 0/3（`.tools/2c-gestures-red`，混合选择仍为 3、Esc 后顺序变化）；`phase3-regressions` 用 `--grep 2C` 0/2（`.tools/2c-handles-red`，两个控制柄只选中一层）；`import-budget` 同条件首次中断，重试 0/2（`.tools/2c-history-red2`，输入失焦后两例 URL 都剩 1）。G 另以模拟 3600 万像素/图重现下次导入与打开项目误拒。F 独立 Node 合成事件及内存验证 729 种选择、18 种读写异常及 4 组文字、历史、预检与重试。其余发现见报告 22。
- G 另以 Node 内存探针复验 4 组真实 PNG 的紧凑 V1 文件名与 MIME 组合、4 项超限、异步改写和错误内容；另发现改写捕获数组会污染下一次保存。`captureProject` 也隔离原始字节，`budget.test.ts` 验证两次捕获互不影响。
- **2C 存档**：续接初版类型、Lint、单测 283 项、`pnpm.cmd e2e tests/layer-references.spec.ts --workers=1 --reporter=dot --output=.tools/2c-resume` 2/2。补清单及快照边界后 `pack.test.ts` + `budget.test.ts` 29/33：异步时移除文件两项、超限先读取素材、紧凑 V1 原始 MIME 大写导致保存失败。修复后扩展四类预算、改写旧清单、真实 PNG 乱序重开，`pnpm.cmd test src/project/pack.test.ts src/project/budget.test.ts tests/budget-size.test.ts src/project/archive.test.ts` 52/52；`typecheck` 与项目/素材/引用局部 ESLint 通过。单测模拟 Image 解码，ZIP 极限使用文件大小替身。
- **2B 最终验收** `ce17bce`：`pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/2b-qa-N` 前台逐片，1、2、3、6 为 37、34、35、32。第 4 片拆跑见下。第 5 片启动中断 `4294967295`，按清单拆成 `picker` + `png-area` 12 项（`-5-area`），`png-effects` + `png-sized` + `png` + `privacy` 15 项（`-5-pixels`），均双 worker。11 份 `.last-run.json` 均 passed，合计 37+34+35+43+27+32=208。`pnpm.cmd tauri build --no-bundle` 首次编译期中断，同命令单独重建成功，主 JS 838.15 kB 有提示。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过，WebView2 使用独立配置；「落点测试」选末两字，插入超 4 MiB 的中文，验证提示、焦点、原值、继续输入得到「落点替换」、分步撤销。另验 4K、调色、装饰、裁剪、拼图、PNG 尺寸、画笔序号切换、删除回选和历史。脚本合成粘贴，未使用系统剪贴板；PNG 检查发往原生的尺寸。
- **2B 第 4 片** `ce17bce`：整片和恢复文件单跑均中断 `4294967295`，不计局部输出。`--list --workers=2 --shard=4/6` 确认 4 文件 43 项。`pnpm.cmd e2e tests/<文件>.spec.ts --workers=1 --reporter=dot --output=.tools/2b-qa-4-<后缀>`：`phase2` 9、`phase3-regressions` 10、`phase3-text` 12、`phase4-recovery` 6+6。输出后缀依次 `phase2`、`regressions`、`text`、`recovery-a`、`recovery-b`。最后两次分别用 `--grep` 和 `--grep-invert` 同一表达式 `a Worker|keeping a valid|cancelled and invalid|a new draft|a stalled startup|storage access`，43/43。
- **2B 联调**：接手 `edit-budget.test.ts` + `layer-budget.test.ts` 30/30。Edge `.tools/2b-start` 8/9，重命名定位双命中，精确匹配后 `.tools/2b-rename` 1/1。新增用例在 `.tools/2b-interaction-red` 复现剪切误报，另有首次 Ctrl+O 未触发及只按下滑块未改变值，夹具改用文件菜单与实际拖动；`.tools/2b-input-red` 复现选区替换跳尾。`tests/budget-size.test.ts` 修前复现单层和组合无法解锁、原始 V1 重写超限导致撤销后草稿失败。
- **2B 修后**：`pnpm.cmd e2e tests/edit-budget.spec.ts tests/layer-budget.spec.ts tests/transform-budget.spec.ts --workers=2 --output=.tools/2b-fix --reporter=dot` 11/11，含清单恰满时下载、文字原选区继续输入和草稿恢复、亮度滑块往返、拒绝裁剪和打码后的像素、合成剪切、单多选拖动与命中。6 文件单测 49/49。`pnpm.cmd typecheck`、`lint`、`test` 34 文件 258 项、`build` 通过（主 JS 838.15 kB 大小提示）；Rust fmt、`cargo test --locked --manifest-path src-tauri/Cargo.toml` 11 项、`python -B scripts/test_smoke_clipboard_windows.py` 模拟 15 项通过。ZIP 临界值用文件尺寸和小数据包计算，未分配 256 MiB 原件。

- **2A**：接手专项 `pnpm.cmd test tests/layer-budget.test.ts src/native/paste.test.ts src/native/clipboard.test.ts` 23/23，原有 16 个失败用例转绿。G 内存复核发现超限图片部分导入和旧剪贴板原件滞留，修复后 `pnpm.cmd test --exclude tests/edit-budget.test.ts` 232/232（排除在途 2B）、Lint 通过；`pnpm.cmd e2e tests/import-budget.spec.ts tests/layer-budget.spec.ts tests/editor.spec.ts --workers=2 --output=.tools/2a-import --reporter=dot` 15/15。含合成外部粘贴大小、PNG 头部尺寸检查、整批回收后重试、替换快照释放 URL、旧项目贴近上限的提示与画布像素。没有使用真实系统剪贴板或分配超限图片。

## 2.0 阶段 1 · 2026-12-29

- **最终桌面** `4202fac`：`pnpm.cmd tauri build --no-bundle` 通过，主 JS 835.45 kB 有大小提示。`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 隔离 WebView2 通过 4K 调色、撤销、装饰、重叠裁剪柄、拼图、指定尺寸 PNG、文字落点和聚焦、创建与编辑分步撤销、七类绘制入口、画笔与序号切换、删除序号回选画笔和撤销重做。合成外部图片事件，未使用真实系统剪贴板。下方收口中的记录为历史。

- **最终 Edge** `4202fac`：`pnpm.cmd e2e --list` 30 文件 194 项。`pnpm.cmd e2e --workers=2 --shard=N/6 --reporter=dot --output=.tools/phase1-qa-N` 前台串行，第 1、2、3、5、6 片通过 37、34、32、27、30。第 4 片 `4294967295`，不计部分输出；按 `--list --shard=4/6` 拆开，`pnpm.cmd e2e tests/<文件>.spec.ts --workers=1 --reporter=dot --output=.tools/phase1-qa-4-<后缀>`：`phase3-regressions` 10、`phase3-text` 12、`phase4-recovery` 12，后缀分别为 `regressions`、`text`、`recovery`。总计 194/194。

- **1F**：补齐同组其他成员删除、锁定拒删与剪切静默拒写后，修前 1F 单测 3/10，修后 `pnpm.cmd test` 216/216。`pnpm.cmd e2e tests/phase3-regressions.spec.ts tests/phase2-independent.spec.ts --grep 1F --output=.tools/1f-final --workers=2 --reporter=dot` 5/5；包括标题、菜单、Delete、合成剪切和 Ctrl+X 连发（修前 `.tools/1f-key-before` 红）。仅使用合成事件和内存数据。F 独立小规模穷举 63,656、确定性随机 24,000，G 另验 5,000 组，未见回选差异。实际系统写入及物理长按未测。
- **阶段收口中**：类型、Lint、前端构建通过，主 JS 835.45 kB。Rust fmt、测试 11 项、Python 模拟 15 项通过。第一次 Edge 第一片及同时运行的 Tauri 均中断，单独重建和 WebView2 冒烟通过；此后增加 Ctrl+X 防连发，须再构建。第一片复跑 36/37，窄栏首键落在启动期，`4964901` 统一等 `aria-busy=false` 并逐次验证宽度，`drawing-tools` 双跑 10/10。全量以最终测试清单为准。

- **1D**：`pnpm.cmd e2e tests/text-placement.spec.ts` 修前 5/8，`.tools/v2-1d-edges-before`。修后与 `tests/project.spec.ts` 合跑 22/22，全新配置打开项目、编辑并逐像素验证。又补关闭帮助/退出文字先于松手，`tests/text-placement.spec.ts tests/phase3-text.spec.ts tests/phase3-regressions.spec.ts --workers=2 --output=.tools/1d-fix2 --reporter=dot` 27/27。首次三文件混跑中断 `4294967295` 不计。`pnpm.cmd typecheck`、`lint`、`test` 205/205、`build` 通过，主 JS 834.82 kB，保留大小提示。F 独立 Vitest 34 项及内存事件检查，G 只读审查。未测真实中文 IME。
- **1E 旧版**：`pnpm.cmd e2e tests/drawing-tools.spec.ts --workers=1 --output=.tools/1e-before --reporter=dot` 两项均失败：左栏仍有三个独立按钮，统一入口不存在。
- **1E 整合**：等「绘制标注」启用再发首个快捷键。G 提示的笔宽 13 变 6 和框选松手退出绘制在 Edge 同时复现（`.tools/1e-edges-red` 3/5）。修复后 `drawing-tools` + `picker` 11/11；进一步加窄窗参数验证，`drawing-tools` + `marker` 13/13，`annotations` 6/6，`ink` 6/6，共 31 个不同用例。`pnpm.cmd e2e tests/<文件>.spec.ts --output=.tools/1e-final-<分组> --reporter=dot`，双文件用 `--workers=2`；只计完整通过的运行。四份同名单测（除 drawing-tools）29/29；类型、Lint、前端构建通过。G 内存复验笔参数、重开和光标。1F 旧版 `transactions` 与 `project-state` 18/23，5 项回选失败。

## 2.0 阶段 1 · 2026-12-28

- **1C**：`tests/project.spec.ts` 14/14，覆盖调整/裁剪、形状蒙版/打码、装饰/取色返回原标签，折叠面板下三类临时工具恢复，换图、同图层 ID 重开、不同项目重置，临时工具无脏状态/撤销记录，以及未选中图层行直接拖排和撤销。Edge 全套按文件前台串行拆分为 44 + 52 + 37 + 43 = **176/176**：第 1 片 44/44；第 2 片导出 16、画笔 6、序号 8、透明滤镜 2、Phase 2 独立 11、Phase 2 9；第 3 片 Phase 3 19、恢复 12、取色 6；第 4 片 PNG 17、打码 4、项目 14、取样/合成/提示 8。并行整片尝试及首次 Tauri 构建出现 Windows 宿主退出码 `4294967295`，无断言或编译错误；改前台串行后上述 Edge、Tauri 构建均完成。最终 `pnpm.cmd typecheck`、`lint`、`test`（200/200）、`build`、`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml`（11/11）、`pnpm.cmd tauri build --no-bundle` 和 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过。Vite 主 JS 832.65 kB，保留 >500 kB 提示。冒烟包含 4K 调整/撤销、曝光/色温/黑白、锐化/模糊、装饰、重叠裁剪/撤销、自动拼图和尺寸导出。
- **1A `f9660a7`**：`pnpm.cmd typecheck`、`lint`、`test`（200/200）、`build`、`tauri build --no-bundle`（832.48 kB 主包有大小提示）通过。`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml`（11/11）通过。未重跑原生窗口操作。
- Edge 163/163：`pnpm.cmd e2e --grep-invert 'editor.spec.ts' --workers=2 --shard=N/5 --reporter=dot --output=.tools/v2-1a-qN` 五片 32+33+41+24+28；另跑 `pnpm.cmd e2e tests/editor.spec.ts --grep-invert '1B' --reporter=dot --output=.tools/v2-1a-q-editor` 原 5 项。长任务及部分并发尝试退出 4294967295，仅计最终完整复跑。先固定运行时代码，独立前台逐片跑。
- 修前 `.tools/v2-tooltip-old` 首次命中、邻项延迟失败；`.tools/v2-1a-mixed-old` 复现旧悬停覆盖 Tab，`v2-1a-focus-old` 复现短扫丢焦点提示。最终 `tooltip.spec.ts` 5/5；F 独立 Edge 复验 Tab 双向、缩小窗口、模拟 DPR 1.25、快速扫过、按下、菜单和对话框。G 独立验证了两层穿透、DPR 1.5、无障碍关联，复审发现的 Esc 后重开、短扫与修饰键问题已修。原有帮助对话框关闭后焦点回 body 和小窗自动滚动收提示保留。
- 1B 旧版：F 只写 `tests/editor.spec.ts`，跑 `pnpm.cmd exec playwright test tests/editor.spec.ts --grep '1B import and layer controls' --workers=1 --output=.tools/f-1b-red --reporter=line`，左侧重复导入与标题按钮两项失败，互斥和撤销两项通过。
- **1B `c5c12d5`**：`pnpm.cmd e2e tests/editor.spec.ts tests/tooltip.spec.ts --workers=2 --reporter=dot --output=.tools/v2-1b-qa` 14/14；`tests/phase2.spec.ts tests/phase2-independent.spec.ts` 同参数输出 `.tools/v2-1b-phase2` 20/20。`pnpm.cmd typecheck`、`lint`、`test` 200、`build`、`tauri build --no-bundle` 通过。G 在 Edge 920×620、模拟 DPR 1.5 验证 Tab、Enter、撤销、裁剪和打码。取色时标题删除与原底栏一致，策略待 1F 统一。

## 2.0 首次接管基线 · 2026-12-28

`main@02b43fc`，`git diff 51fec7b -- src src-tauri tests package.json pnpm-lock.yaml playwright.config.ts vite.config.ts` 为空。复用已核实的 localhost:1420 Pixel Studio Vite；Windows GNU / Edge，版本见[矩阵](UPGRADE_MATRIX.md)。

|实际执行|结果|
|---|---|
|`pnpm.cmd typecheck`、`pnpm.cmd lint`、`pnpm.cmd test`|通过；Vitest 28 文件，200/200。|
|`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --locked --manifest-path src-tauri/Cargo.toml`|通过；Rust 11/11。|
|`python -B scripts/test_smoke_clipboard_windows.py`|模拟 Win32 接口 15/15，未访问用户剪贴板。|
|`pnpm.cmd e2e --list`；`pnpm.cmd e2e --workers=2 --shard=N/5 --reporter=dot --output=.tools/v2-base-rN`（N=1…5）|实跑 Edge 32+38+29+30+29＝158/158，27 文件。分片逐一完成。|
|`pnpm.cmd build`、`pnpm.cmd tauri build --no-bundle`|前端和桌面 release 构建通过，主 JS 831.43 kB，有 >500 kB 提示；不含安装包。|

最初后台 Edge、Tauri 及部分分片尝试中断（退出码 4294967295，无具体报错，原因未确认），不计成功；以上统计取前台独立完整退出结果。C 在独立 Edge 页确认平移提示遮挡、临时工具丢标签、文字按钮连建。B 内存探针检查打码坐标及拆分矩阵，主线独立复现 10,001 层清单拒绝，详见矩阵。历史 Windows 文件落盘、异常恢复及非交互站 PNG 读回未在基线重复。

## 通用命令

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
5. 接近 8K、累计超过 1.28 亿输入像素或大量图层时，记录峰值内存、导入和导出时间、重置后资源释放。当前仅做边界检查，尚无持续压力测试数据。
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

---

## Phase 3 文字图层验收（2026-12-25）

本轮范围是 PRODUCT §5.8 的文字项：文字内容、字体/字号/颜色、粗斜下划线、三态对齐、行间距、背景、描边与阴影。箭头、标注、形状和 Phase 4 尚未开始。

|检查|实测与标准|
|---|---|
|类型、Lint|通过。`pnpm typecheck`、`pnpm lint` 无报错。|
|前端构建|通过。`pnpm build` 生成 `index-CEtQmqTt.js` 744.87 kB（gzip 236.99 kB）、`index-B53Ctrs7.css` 24.66 kB（gzip 6.31 kB）；主 JS 仍超过 Vite 的 500 kB 提示阈值。|
|Vitest|50/50（9 文件）。新增 `tests/text.test.ts` 9 条：addText 居中/选中/textFocus/撤销、输入会话合并一步与样式独立一步、锁定/隐藏/空文字保护、文字不可裁剪打码、normalize 边界、duplicate 深拷贝与命名、字体 CSS、shadow CTM 缩放、组内删除/复制/对齐/解组。|
|tests/phase3-text.spec.ts|12/12（独立 QA 编写；本机 GPU 30.2 s，--disable-gpu 软件栅格 32.8 s）。T 新增/多行一次撤销/字号独立撤销；字体颜色粗斜下划线；行距与三态对齐；背景描边阴影；字段与画布移动；内部复制粘贴；排序/锁隐删；裁剪打码互斥与图片裁剪回归；100% 预览与导出（阴影用 near8 容差计数 + 无阴影基线）；禁用颜色控件；组内双击；右下角等比缩放。|
|tests/phase3-regressions.spec.ts|7/7（独立 QA 编写，13.6 s）。适应窗口/75%/100% 的阴影预览-导出映射；组内编辑后 ArrowRight、Ctrl+D、Ctrl+Shift+G、Delete、合成 Ctrl+C/V/X 的整组命令与撤销；blur 后画布拖动扩为整组；三层组的整组上下移边界禁用、移层与撤销重做；两层组占满栈两端时上下移均禁用及解组后恢复。|
|其余回归|`tests/editor.spec.ts` 5、`tests/opaque.spec.ts` 2、`tests/phase2-independent.spec.ts` 9、`tests/phase2.spec.ts` 9、`tests/png.spec.ts` 1、`tests/privacy.spec.ts` 4 全部通过。|
|Playwright 合计|修复后 49/49（`pnpm e2e`，1 worker，1.3 m；日志 `.tools/final-e2e-4.log`）。|
|Rust|1/1。`cargo test --locked --manifest-path src-tauri/Cargo.toml` 通过。|
|Windows 构建与交付|`pnpm tauri build --no-bundle` 成功（最终源码含组内编辑提示）。EXE 22,895,266 字节（2026-12-25 11:00:31），SHA-256 `1404A3ECF07C0A75783E4AC7DD0342656E4A8058522CDCC8C49D4EB700C02313`；`WebView2Loader.dll` 160,880 字节，SHA-256 `86545B66CDB0603BC26B626FB9AD610CB6E71F28D468F5EA66DF23B03DDA96D5`。两者哈希与 `src-tauri/target/release` 一致，并已同步 `.tools/PixelStudio-Windows`。|
|Windows 原生冒烟|`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 退出 0，输出 “WebView2 loaded the editor and switched to 3840x2160”。未对便携副本另跑。|
|GitHub Actions|修复后 [run 51716560083](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51716560083)（head 1289c31）全部步骤 success（含 49 条 e2e、Windows 构建与 WebView2 启动；job 完成于 03:31:03Z）；首次 run [51713793436](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51713793436) 的唯一失败与修复见下。|

文字布局以 Canvas TextMetrics 的实际 ink 包围盒、`textPadding=max(8,fontSize/6)` 与描边外扩计算图层框，因此大字号、紧行距、斜体和粗描边不再被旧矩形 clip 裁切；背景仍铺满图层框，阴影可超出框而不进入命中范围。`drawTextBody` 同时用于 Fabric 预览与 1× PNG。Canvas2D 的 shadow 是设备像素量，不随视图 CTM 缩放；`textShadowScale` 从当前变换读两轴缩放，offset 按轴、blur 按 sqrt(x*y) 几何平均补偿。fit≈47.1%、75%、100% 的独立阴影回归在按 view 映射后四边/中心误差 ≤3 CSS px，100% 预览对导出仍逐像素分类一致。

### 独立测试与代码审查（真实子智能体）

- `textui`（task-4）只写 `src/ui/TextPanel.tsx` 与 `src/ui/editor.css`：完整文字属性控件、原生 color 的 draft/commit 处理、textarea 的 begin/update/end 会话、锁定提示与禁用未启用配色。
- `qa`（task-5、8、10、11）只写 `tests/phase3-text.spec.ts`、`tests/phase3-regressions.spec.ts`（以及 .tools 探针）。主测试从 12 条开始；review 每轮发现后分别补了 4 条独立回归、再补 1 条组内 blur 拖拽扩组、2 条上下移/解组边界，最终 7 条。全部只用合成 ClipboardEvent/DataTransfer，不触碰系统剪贴板；没有修改 src。
- `review`（task-6）首轮：无 blocker；1 个 major 为描边/阴影/低行高/斜体被 layer 矩形硬 clip；3 个 minor 为组内双击不能编辑、未启用的颜色控件会被改色启用、自由缩放 fontSize 公式松手轻微跳动；另有 nit 与过期文档。主智能体改为 ink 布局并移除硬 clip、组内双击临时单成员编辑、禁用未启用颜色、按主导轴 fontSize 缩放，并请 QA 同步更新第 4 条测试及补回归。`review`（task-7）复验四项修复通过，但发现新的 major：zoom≠1 时阴影位置大小与导出不一致（fit 时偏 +21 px）；minor：组内 inline 后方向键/删除等只动单成员或留下孤儿组。主智能体实现 `textShadowScale` 与 `expandGroupSelection` 的整组命令、pointerdown 恢复整组、单成员残留组可 ungroup、LayerPanel 整组边界；`review`（task-9）独立复验前两项通过并发现 LayerPanel `canMove` 仍用 raw selectedIds（已修，QA 补两条边界测试），随后确认无 blocker、无未关闭 major。
- `review` task-9 最后保留 2 个已接受的 minor：组内 inline 单成员时 TextPanel 的位置/旋转/不透明度是对象级，只改当前成员（已加可见「组内编辑」提示并写入 ARCHITECTURE/DECISIONS）；拖拽缩放过程中阴影随临时 CTM 放大、松手按固定 shadow 值重绘而回缩（导出用最终参数，不影响正确性）。
- review 的独立实测：typecheck/lint 0、Vitest 50、phase3-text 12/12、phase3-regressions 7/7；shadow 的 DPR1/DPR2、fit/100% 与 rot30 fit/100% 六场景 alpha/质心/边框比值 0.91–0.99、偏差 ≤3 px。主智能体最终复跑全量 49/49、typecheck/lint、Vitest 50、build、Rust 1/1、Tauri 构建和 WebView2 冒烟。

### CI 首次失败与阴影阈值修复（2026-12-25）

首次推送的 GitHub Actions Windows verification（[run 51713793436](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51713793436)，b9972b8）在 49 条 e2e 中 48 passed / 1 failed，其余步骤成功。唯一失败是 tests/phase3-text.spec.ts 的 100% 预览/导出用例：在启用背景、描边与阴影后断言 [139, 92, 246] 的 alpha≥250 纯色像素 >500，CI 实测 368。CI 的 Windows runner 没有 GPU，Edge 使用软件栅格；本地加 --disable-gpu 可精确复现 368。同一画面在两种后端下 alphaBox 与 alphaCount 完全相同（58735），只是柔和阴影的通道量化不同：GPU 纯紫 1766 / near8 4473，软件纯紫 368 / near8 4379（near8 为 alpha≥250 且 RGB 每通道差 ≤8）；两者 near8 质心约 (986,563)、无阴影基线均为 0，说明阴影存在、位置正确，不是产品回归。

测试修复（提交 1289c31）只改 tests/phase3-text.spec.ts：用 nearColor(...,8) 统计阴影色（>1000），增加启用阴影前的 noShadow 基线（near8 为 0），并断言阴影质心在文字中心右下（x/y 各 > center+10）且 alphaBox(styled).right > alphaBox(noShadow).right（+9 px）。预览/导出的 opaque、empty、partial 逐像素 parity 与逐通道 ≤2 容差没有放宽。修复后 pnpm e2e 49/49（1.3 m）；--disable-gpu 下 phase3-text 12/12（32.8 s），本机 GPU 12/12（30.2 s）；typecheck/lint 通过，Vitest 50/50。QA task-12 只读调查，未改 src/tests。重跑 [run 51716560083](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51716560083)（head 1289c31）全部步骤 success（49 条 e2e、Windows 构建、WebView2 启动；job 完成于 03:31:03Z）。

### 未验证项与已接受限制（Phase 3 文字）

- 真实中文输入法组合（IME composition）、系统字体在其它机器/DPI 的度量差异、超长文本或大字号性能、旋转+缩放同时进行、非均匀缩放下的 blur 近似与 stroke/shadow 是否应随字号等比例（当前为固定值）；真实 Tauri 文本输入/剪贴板仍以浏览器 Edge 自动化为准。
- 图层框包含 ink padding（max(8,fontSize/6)）与描边外扩；大字号文字层框会明显大于字形。背景铺满图层框，阴影可溢出且不影响命中/拖动范围。文字缩略图暂用 Type 图标而非内容预览。
- 组内 inline 编辑会临时把一个成员作为活动选中项（groupId 保留）；对象级位置/旋转/不透明度只改它，结构命令保持整组，TextPanel 有提示。已接受缩放结束瞬间阴影固定像素回缩（导出准确）。
- CI 无 GPU 的软件栅格已用 --disable-gpu 本地复现并验证；未在该 CI 运行中单独打印字体/DPR。

- `.tools/PixelStudio-Windows` 为最终 22,895,266 字节 EXE + DLL 同步副本；此前 Phase 2 / 首次文字构建哈希已过时。

## Phase 3 基础标注 · 2026-12-25 下午

- 主线 pnpm.cmd typecheck、lint、test（58/58）、e2e（Edge 55/55，1.5 分钟）、build 全部通过。新增 tests/annotation.test.ts 8 项、tests/annotations.spec.ts 6 项。Vite 主 JS 为 753.17 kB，仍有分块提示。
- 首次全量 48/55。Vite 热更新后页面实际模块含时间戳，测试通过裸路径动态导入了另一个空 store。实测同一页新增文字后分别读取到 1 层与 0 层。phase3-regressions.spec.ts 改用同源资源中真实加载的模块地址，未放宽断言。原热更新环境 7/7，随后重启 Vite 全量 55/55。日志在 .tools/marks-hmr.log 和 .tools/marks-final.log。
- Edge 920×620 检查侧栏及绘制布局。另用 DPR 1.5 验证松手前实时预览像素、组合复制和撤销。独立审查发现删层后同名、角点缩放线条导致端点偏移，修复后覆盖编号空缺、轴向手柄长度、端点像素及撤销。
- cargo test --locked --manifest-path src-tauri/Cargo.toml 1/1，pnpm.cmd tauri build --no-bundle 通过。node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe 启动和切换 4K 通过。本机额外 WebView2 探针 .tools/marks-native.mjs 验证画箭头、撤销与重做。触控、跨屏 DPI、安装包和远程 MSVC 未验证。

## Phase 3 画笔与荧光笔 · 2026-12-25 傍晚

- pnpm.cmd typecheck、lint、test（67/67）、e2e（Edge 61/61，1.8 分钟）、build 全部通过。新增 tests/ink.test.ts 6 项、src/canvas/inkGesture.test.ts 3 项、tests/ink.spec.ts 6 项。日志见本地 .tools/ink-final.log。
- 单笔交叉 alpha 102，两笔叠加 163。覆盖实时预览、取消、成点、逐笔历史、80% 缩放、编辑、旋转、极限缩小固定端和撤销。Edge 920×620、DPR 1.5 下验证连续画、分组复制和撤销。4K 额外探针含 10003 个点，默认画布与解码导出比较，32 个像素的 alpha 差值超过 4，最大差值 26。开启 willReadFrequently 的读取优化画布与默认导出对比有 14088 个像素超过该阈值，未达到探针设定的少于 100 个像素目标。两种探针导出最大 alpha 均为 102。不同栅格路径的抗锯齿结果不保证完全一致。
- cargo test --locked --manifest-path src-tauri/Cargo.toml 通过 1/1。pnpm.cmd tauri build --no-bundle 和 node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe 成功。额外 WebView2 实测 4K 画点、连续荧光笔、撤销重做和选中读取属性。未测实际触控笔、跨显示器 DPI、安装包和远程 MSVC。Vite 主 JS 仍超过 500 kB。

## Phase 3 序号标记 · 2026-12-25 晚

- pnpm.cmd typecheck、lint、test（74/74）、e2e（Edge 68/68，1.7 分钟）、build 全部通过。新增 tests/marker.test.ts 7 项和 tests/marker.spec.ts 7 项。日志见本机 .tools/badge-full.log。Vite 主 JS 763.78 kB，仍有分块提示。
- 验证了撤销分支、复制改号、整数限制、9999 回绕、满号检测、多位数居中、黑白字切换、80% 缩放与平移后 PNG 坐标。补测 50% 透明度下数字与底色 alpha 一致，16 像素标记组合缩小后固定端不漂移，放大与撤销正常。另用 Edge 920×620、DPR 1.5 验证小窗口、四位数预览、放置和编辑。
- cargo test --locked --manifest-path src-tauri/Cargo.toml 1/1，pnpm.cmd tauri build --no-bundle、node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe 通过。本机 .tools/badge-native.mjs 另测便携版 4K 画板连续放置、撤销重做、编号改为 2026 后自动放置 2027。未验证真实触控、跨显示器切换、安装包和远程 MSVC。

## Phase 3 画板取色器 · 2026-12-25 深夜

- pnpm.cmd typecheck、lint、test（81/81）、e2e（Edge 76/76，3.0 分钟）、build 通过。新增 tests/picker.test.ts 7 项、tests/picker.spec.ts 6 项、tests/sampler.spec.ts 2 项。日志见本机 .tools/pick-full.log。Vite 主 JS 771.20 kB，仍有分块提示。
- 单元测试检查边界、缓存复用与释放、透明度、锁定、文本和笔迹改色及历史。Edge 验证半透明叠加、棋盘及手柄排除、平移缩放、悬停与固定颜色隔离、拖动松手、取消、已有图层改色和新标注默认值。单色 256 级 Alpha 与 PNG 解码逐像素一致。921×621、DPR 1.5 下修复前中心为 (959,539)，修复后 (960,540)。取色期间 Delete 和方向键不再修改目标图层。
- 本机额外探针 .tools/pick-redaction.cjs 验证旋转、翻转和圆形蒙版下的纯色遮挡取色、隐藏层排除与越界返回空。未触碰系统剪贴板，未实测 Ctrl+C 复制至其他应用。
- cargo test --locked --manifest-path src-tauri/Cargo.toml 1/1、pnpm.cmd tauri build --no-bundle、node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe 通过。.tools/pick-native.mjs 对便携版验证 3840×2160 透明取色、序号采样、应用及撤销。未做远程 CI、安装包、真实触控与跨屏或极限内存测试。

## 2026-12-27 · Phase 3 图片调整第一批

- tests/adjustments.test.ts 覆盖值域、预览、取消、历史与操作冲突。src/adjustedSource.test.ts 检查缓存隔离、复用与释放。tests/adjustments.spec.ts 和 tests/tone-composite.spec.ts 使用 Edge 验证滤镜顺序、透明像素、拖动与输入、重置、同源副本、裁剪、翻转、旋转、圆形蒙版、遮挡、取色和导出。
- 首轮 82 项通过后独立审查补充两种拖动中断。修复前，按 Tab 后继续拖动再撤销得到 60，合成 window blur 后继续拖动到松手得到 55，两者都应为 0。修复后这两项均通过，并确认取消后可重新拖动。窗口失焦使用合成事件，未模拟系统 Alt+Tab。
- Edge 920×620、DPR 1.5 单独验证了亮度输入和撤销。运行 node scripts/smoke-windows.mjs .tools/PixelStudio-Tone-2f8dcae/pixel-studio.exe 通过。WebView2 切换 3840×2160 画板，合成粘贴 300×200 PNG，亮度 −50% 后中心像素由 #804020 变为 #402010，撤销后恢复。该脚本不读写系统剪贴板。
- pnpm.cmd typecheck、lint、test（Vitest 91/91）、e2e（Edge 84/84）、build、cargo test --locked（1/1）、pnpm.cmd tauri build --no-bundle 和 Windows WebView2 4K 亮度与撤销验证通过。
- 主 JS 分块超过 500 kB，构建有警告。未测试超大图持续拖动性能、真实切窗、触控、跨屏 DPI、安装包或远端 CI。

## 2026-12-27 · Phase 3 曝光、色温与黑白

- tests/adjustments.test.ts 增加缺省字段、黑白参数保留、全量重置及撤销覆盖。tests/color-adjustments.spec.ts 在 Edge 验证 EV 倍率和滤镜顺序、透明度、冷暖通道、黑白切换、遮挡、取色与导出，新增套件 4/4 通过。
- WebView2 冒烟从 3840×2160 画板内的测试色块读取像素。曝光 −100 后为 [64, 32, 16, 255]，色温 +100 后为 [64, 32, 12, 255]，开黑白三通道相等，关闭恢复暖色像素。Edge 920×620、DPR 1.5 确认控件与重置可用。
- 独立审查在 Edge 验证不同尺寸和色温，像素误差 ≤1，矩阵上限 200 个。主线 4K 探针连续更新 30 次，缩放绘制到 1280×720，平均请求间隔约 11 ms、最大约 128 ms。结果仅代表该探针及本机环境，未验证完整编辑器大图持续拖动帧率。

## 2026-12-28 · Phase 3 锐化与整图模糊

- 独立 Edge 专项套件与旋转、翻转、蒙版、裁剪副本合成共 5/5。用例覆盖锐化对比度、模糊原图半径、透明边缘、越界输入、历史、重置、取色和遮挡。抗锯齿笔刷黑白对照在锐化、模糊及叠加时逐像素一致。半透明边缘保持 [80, 80, 80, 128]。
- Edge 920×620、DPR 1.5 验证新增控件与重置。Windows 4K 画板预览验证色彩处理叠加锐化和模糊，再一次重置。独立渲染探针 3840×2160 原图、缩放到 1280×720 并读取单像素，首次约 81 ms，后续约 14–16 ms。该数字仅代表本机探针。

## 2026-12-28 · Phase 3 图片装饰

- 装饰与调整专项 10/10。独立 Edge 对照覆盖透明、半透明、旋转、裁剪、圆角描边、渐变、框外阴影、取色色值及重置撤销。确认 50% 图层不透明度只应用一次。短窗侧栏无横向溢出。
- Windows WebView2 4K 画板切换 100% 后验证外边距 40 px、纯色背景 HEX、图像原像素和重置。普通装饰单测检查设备边界、旋转矩阵及阴影可见范围。
- Edge 探针对 4K 目标绘制带阴影装饰，稳定约 65–70 ms（含同步单像素读回）。0.48× 缩放的 1080P 目标稳定约 14–16 ms。临时画布复用 A/B 改善有限，保留用后释放。

## 2026-12-28 · Phase 3 自动拼图

- 5 项纯布局和 4 项历史测试覆盖四种布局、旋转、阴影、约束及重复应用。独立 Edge 专项 7/7，验证四种布局导出的尺寸与像素、留白、统一装饰、部分选择、无效输入、锁定/成组及单独编辑。
- Windows WebView2 从 3840×2160 画板导入两幅图片，横向等高拼图后画板为 180×74，一次撤销恢复为 3840×2160。
- 选区从两张变三张再往返，面板保留已填数值和手动适配设置。独立探针对 84 组旋转和装饰布局验证边缘。最终 Vitest 111/111、Edge 103/103、Rust 1/1 及 Windows 构建与冒烟通过。

## 2026-12-28 · Phase 4 项目保存与打开

- 独立 Edge 项目专项 5/5。仅凭下载的项目包重开，验证可编辑文字、打码副本、装饰及调整，PNG 像素一致，ZIP 只打包一次同源素材。覆盖坏包/取消、拒绝下载、已打开文档的撤销保存点及跨项目的同内容文件名。
- Rust 测试覆盖目标扩展名、授权状态、失败原件保留、原子覆盖和超限拒绝。Python zipfile 与应用 ZIP STORE 双向读取验证通过。无新增依赖。
- 最终 Edge 108/108、Vitest 131/131、Windows Rust 5/5。独立 WebView2 实测系统另存为、Ctrl+S 原址覆盖、新建后打开恢复两个可编辑图层、取消保存保留未保存并不创建文件。Windows 探针仅操作测试进程与隔离目录。

## 2026-12-28 · Phase 4 自动保存与异常恢复（已验收）

- `67ece58` 已补齐恢复对话框和草稿状态。`scripts/smoke-recovery.mjs` 在专用临时配置中写入合成素材，等待草稿提交，强制结束测试进程后复用同一配置重启。恢复后对比 PNG 全图、未保存状态、再次编辑与撤销，确认不沿用原保存授权，丢弃后再次重启无草稿。保存接口用测试授权模拟。
- 本轮最终代码类型、lint、Vitest 173/173、Rust 5/5、Tauri 及两种 WebView2 冒烟通过。Edge 恢复专项 10/10。全量首轮 118/120，标记与取色在定向复跑通过；取色已等待启动检查完成。

## 倍率与精确尺寸 PNG（2026-12-28）

- 最终 Vitest 179/179、Edge 126/126、Rust 5/5、Windows WebView2 恢复及缩放 PNG 载荷、前端和桌面构建通过。PNG 专项验证条纹、透明度、非等比文字阴影、上限与视口独立性。

## 区域与选中对象 PNG（2026-12-28）

- `main`：原生替换 `2b61e5d`、导出 `a34f1dd`、桌面脚本 `739c86b`。`pnpm.cmd typecheck`、`lint`、`test` 192/192、`e2e --workers=3 --reporter=dot` 137/137、`build`、`cargo fmt --check`、`cargo test --locked` 8/8、`tauri build --no-bundle` 均通过。PowerShell 禁止运行 pnpm.ps1，使用 pnpm.cmd。部分并发命令曾以 4294967295 中断，已重新完整执行。主 JS 827.03 kB，仍有体积提示。
- `tests/png-area.spec.ts` 在 1.5 DPR 读取实际下载内容，涵盖区域 2× 条纹、透明度、非法坐标和边缘单像素、画外裁切、锁定与隐藏、选中对象、打码、蒙版、预设、留边、裁切及快捷入口。`tests/png-effects.spec.ts` 补回归：奇数留边时四侧紧邻的画外装饰不得着色。独立 Edge 探针复验 40/40 贴边组合，以及组内文字和细线/箭头。
- `node scripts/smoke-export-windows.mjs .tools/PixelStudio-Area-a34f1dd/pixel-studio.exe` 操作测试进程的系统对话框，临时目录实际写入并解码 120×100 区域及 240×160 选中 PNG，14 个 RGBA 点全部符合。`--payload-only` 仅供诊断。`smoke-windows.mjs`（4K、调整、拼图、裁剪、倍率载荷）和 `smoke-recovery.mjs`（强退、重启、取消、关闭失败）也通过。未测安装包、远程 CI 与极限内存。

## 多格式导出与系统复制（2026-12-28）

应用 `51fec7b`，开发版 `.tools/PixelStudio-Export-51fec7b/pixel-studio.exe`，与 release 相同，SHA-256 `9FFB3E0F5D47E6DB899391FC81C923D764C1EB58761CDD34249F39983C635717`。命令在项目根目录运行。每个桌面脚本单独启动测试实例，使用临时 WebView2 配置。

```powershell
$exe = '.tools/PixelStudio-Export-51fec7b/pixel-studio.exe'
node scripts/smoke-export-windows.mjs $exe
node scripts/smoke-windows.mjs $exe
node scripts/smoke-recovery.mjs $exe
```

|检查|结果|
|---|---|
|同一源码的构建与单测|类型、lint、Vitest 200/200、Rust 11/11、fmt、前端及 Tauri `--no-bundle` 构建通过。主 JS 831.43 kB，仍有体积警告。|
|Edge|`pnpm.cmd e2e --workers=2 --shard=N/5 --reporter=dot --output=.tools/final4-51fec7b-N`，N 为 1 至 5。逐一核对 `.last-run.json` 均为 passed，`--list` 共 158 项、27 文件。包含 `tests/export-{formats,clipboard,retry}.spec.ts` 与序号缓冲故障回归。|
|独立交互复核|F 在 920×620 Edge 通过 6 组。核对质量 1、100、非法值、透明度、重试参数、Ctrl+E、历史和迟到响应。原生保存、系统剪贴板为模拟接口，超时缩短至 100 ms。|
|Windows 真实文件|系统保存窗口实际写入三格式 × 两范围共 6 个文件，逐一解码。指定区域带留边 120×100、选中对象 2× 240×160，PNG 逐通道精确匹配，JPEG 白底、WebP 透明正确。有损采样点 RGB 各通道误差 ≤8，Alpha 精确匹配，质量 94。|
|Windows 4K 与恢复|3840×2160 编辑、像素、裁剪、调整、装饰、拼图和撤销通过；0.5× PNG 检查保存请求中的 1920×1080。强退重启、恢复像素、撤销、取消关闭、模拟清理或销毁失败后继续编辑、丢弃后重启也通过。|

上述桌面结果见本机 `.tools/final4-51fec7b-{native,4k,recovery}.log`。`--payload-only` 只能检查保存请求，不能代替文件落盘验收。

### Windows 系统 PNG 读回（15:25）

测试工具 `61eb8ed`、`17761aa`，本机 Windows、Python 3.14、Pillow 13、Node 24 和仓库的 Playwright。真实验证需要 Windows 10 或更高版本的 Job 列表支持、WebView2、非交互窗口站权限。仅在该登录会话的非交互站没有其他剪贴板使用者时运行。测试实例之间互斥，私有桌面仍与同站其他程序共享剪贴板。无法核实隔离或已有内容时停止，不要手动清空或绕过检查。

```powershell
python -B scripts/test_smoke_clipboard_windows.py
python -B scripts/smoke-clipboard-windows.py .tools/PixelStudio-Export-51fec7b/pixel-studio.exe
```

- 首条只用模拟 Win32 接口，最终 15/15 通过。含非测试进程、交互站、未知所有者、无主数据、归属改变、查询和关闭失败、迟到写入、读取和清理同时报错。另覆盖 Job 配置失败、属性更新失败、进程启动失败和授权后超时叠加 Job 终止失败。正常用户窗口站另实测 `check_station` 拒绝，未打开其剪贴板。
- 第二条从 Python 入口启动。编辑器在创建时加入独立 Job。核实 WebView2 进程、私有桌面窗口、临时配置、剪贴板空闲，收到驱动就绪信号后再次检查，才允许复制。选择 JPEG、选中对象、2×，用 Win32 读取测试浏览器持有的 PNG，解码 128×64。像素 `(0,0)` 透明、`(32,32)` 红色不透明、`(95,32)` 绿色 Alpha 128。清理前再验归属，进程退出后确认空。驱动合并为一次 35 秒可见文本断言后复跑通过，日志 `.tools/final4-51fec7b-clipboard-final.log`。
- 独立本机探针 `.tools/final4-job-termination.py` 在启动编辑器及 WebView2 后、尚未操作剪贴板时，确认第二实例被拒；强制结束 Python 后两个进程均在 5 秒内退出，互斥锁可再次获取。日志 `.tools/final4-51fec7b-kill.log`。未注入真实系统写入永久阻塞或写入期间断电。

接手复验 6A，Edge export-formats 与 export-retry 共 18/18 通过（31.5 秒）。
