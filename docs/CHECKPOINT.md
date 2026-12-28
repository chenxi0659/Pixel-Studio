# Pixel Studio 接手检查点 · 2026-12-28

## Phase 4 · 隔离剪贴板及异常退出通过（15:22）

- `main`，应用 `51fec7b`、说明 `eb5a3b7`、测试 `61eb8ed`，本地未推送。接手的 5 个文件已全部整合，另新增 `scripts/test_smoke_clipboard_windows.py`。主线在 `smoke-clipboard-windows.py` 采用 `PROC_THREAD_ATTRIBUTE_JOB_LIST` 创建即加入 Job；分离驱动启动与复制超时，授权失败后最多 640 次间隔 50 ms 的等待，`smoke-clipboard-windows.mjs` 等待真实写入提示。E 写失败回归，主线补非本 Job 浏览器拒绝及重试时长断言。
- 本轮 Python 11/11、Node 语法和 Prettier、WinSta0 拒绝、非交互站读回 128×64 PNG 和三个精确 RGBA 点通过。`.tools/final4-job-termination.py` 确认第二实例拒绝、强制结束 Python 后测试进程树退出且锁释放。可查 `.tools/final4-51fec7b-{clipboard,kill}.log`，无需重跑。未模拟写入期间断电，非交互窗口站不应有其他剪贴板使用者。
- 下一项：汇总 G 复审，收尾 Phase 4。应用、测试集和锁文件相对 `51fec7b` 未变，原全量结果继续有效。详细步骤见 [TESTING](TESTING.md)。

## Phase 4 · 新副本六文件、4K 和恢复通过（15:18）

- `main` 基线 `e7886e7`，应用 `51fec7b`，本地未推送。整合接手的 README、架构与决策，修订测试记录。仅剪贴板测试脚本在途，E 单独负责新增 Python 单测，主线维护 `.py` 和 `.mjs` 驱动。
- 新副本 `smoke-export-windows.mjs` 实际保存与解码 6/6；`smoke-windows.mjs` 4K 编辑及倍率载荷通过；`smoke-recovery.mjs` 实际强退和重启、模拟保存授权与关闭失败、丢弃后无残留通过。日志在 `.tools/final4-51fec7b-{native,4k,recovery}.log`。F 独立交互 6/6 组，证据 `.tools/resume51-f/result.log`。已补充超时后复制限制和浏览器下载说明。
- 接手原脚本本机模拟探针 `.tools/final4-e/review.py` 23/23。下一步加 Windows Job 约束、延长授权后写入及失败清理等待，验证拒绝路径和真实非交互站 128×64 PNG。仍禁止读写用户剪贴板、发布或推送；极限内存待后续。

## Phase 4 · 浏览器全量核对（15:16）

- `main`，基线 `da88bcd`，应用 `51fec7b`，仅本地。接手 5 份未暂存文件：`README.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`scripts/smoke-clipboard-windows.{py,mjs}`，无未跟踪项。此次只提交交接记录。旧工作树与 1420 服务保留。工具列出 Astra、Sol，未提供并发上限查询；两名默认模型 general，F 独立核验说明（仅 `.tools/resume51-f`），G 只读审查脚本，主线整合与操作 Windows。
- `.tools/final4-51fec7b-{1..5}/.last-run.json` 均 passed，结束于 15:11–15:13。无源代码改动，`pnpm.cmd e2e --list` 确认 158 项、27 文件。交付副本与 release 的 exe SHA-256 均为 `9FFB3E0F5D47E6DB899391FC81C923D764C1EB58761CDD34249F39983C635717`。无需再构建或重跑这五片。
- 已发起六文件保存，按 `.tools/final4-51fec7b-native.log` 核实，继续 4K、恢复。G 提醒脚本应限制测试进程树，并给授权后的剪贴板写入完整等待时间。保留验证归属和拒绝交互站逻辑，再做私有桌面读回。未验证极限内存及发布。

## Phase 4 · 序号预览和桌面构建（15:11）

- `main`，`59e5d41` 后的代码 `51fec7b`，仅本地。未提交两份剪贴板脚本由 E 和主线按文件隔离。G 复核三项及重试通过，另查出渲染异常使 Fabric 主画布残留平移与 0.5 透明度。主线独立复现，`MarkerBufferError` 仅由 `Picture` 在预览重试一次；持续失败只标记本帧预览不完整。下次正常绘制清除提示。导出继续抛错。
- G 复验瞬时与持续故障、撤销重做、缩放 11 个状态通过。主线 Edge `tests/marker.spec.ts` 与 `tests/png-effects.spec.ts` 的 lost 两项通过；类型、lint、Vitest 200、Rust 11、fmt、前端与桌面构建通过。15:10:59 新 exe 23,095,206 字节，已复制到 `.tools/PixelStudio-Export-51fec7b/`，主包 JS 831.43 kB 有体积提示。此前被中断的 `.tools/final4-preview-build.log` 已过时，直接执行 `pnpm.cmd tauri build --no-bundle` 退出 0。
- 下一步：全量 158 项、27 文件分 5 片，15:11 发起 1、2，结果以 `.tools/final4-51fec7b-N/.last-run.json` 为准。新副本依次确认三格式落盘与像素、4K、恢复和加固脚本的私有桌面读回。未验证极限内存、远程和发布。

## Phase 4 · 重试复验（15:06）

- `main`，基线 `0ef625f`，接手 `8185c0d`，代码 `79443fd`，本地未推送。两份 `scripts/smoke-clipboard-windows` 脚本仍在途。E 在 Python 文件内加固清理，不并发改它。
- F 独立 8/8 组（`.tools/final4-f/result.log`）。`Actions.dismissNotice` 从导出设置入口清掉旧提示。`.tools/final4-notice-red` 两项失败，`final4-notice-green` 定向 3/3 通过。保留 Ctrl+E 只导出整个画板且不消费自定义参数。类型、lint、Vitest 200/200、build、改动文件 Prettier、Rust 11/11、fmt 通过，主 JS 830.96 kB 有体积提醒。
- 旧 `0ef625f` 同时跑 Edge 和 Tauri，15:04 退出 4294967295，停在第 49 项和编译中。后续以 `79443fd` 为准，独立构建，分片检查全部 157 条 Edge，通过后核实桌面副本、整理说明。E 指出测试失败后异步写入迟到和进程清理两个问题，尚待复验。

## Phase 4 · 终验接手（15:01）

- `main` 接手 `0ef625f`，领先远端跟踪分支 32 个提交，本地未推送。与最近交接 `6ddc7a0` 比对，`6fde2fb` 已修原生延迟读取及两个入口共用 `checkLayerAddition`，`0ef625f` 已修序号缓冲和质量端点，均含回归。仅 `scripts/smoke-clipboard-windows.py` 和同名 `.mjs` 有在途修改（进程互斥、二次核验授权、按归属清理），无未跟踪项。本次仅交接文档。
- `.tools/resume-{review,drops,paste}/.last-run.json` 状态 passed，无完整总数。14:43 旧 exe 保留旧结论。接手时无构建或测试进程，仅复用 Vite 1420。F 在 `.tools/final4-f` 验交互，G 只读审查主线，E 复核隔离脚本；默认模型，并发三名，工具未提供上限查询。
- 下一步验证当前源码全量与构建，独立副本完成六文件、Win32 PNG、4K 及恢复，审阅并提交在途脚本，更新使用说明、测试和交接。仅历史结果见下，勿将旧中断当作新任务。

## Phase 4 · 已读回 Windows PNG，进入独立审查修复（14:55）

- `main`，接手记录 `14291b1`、重试与超时 `5256807`、隔离脚本 `267a58d`。接手时暂存及未跟踪的相关代码已整合，本次补文档，本地未推送。
- `python scripts/smoke-clipboard-windows.py src-tauri/target/release/pixel-studio.exe` 在 14:43 的旧版通过；私有 HDESK 上同时核实测试编辑器、浏览器及嵌入窗口，在非交互站核实剪贴板为空，读回测试浏览器拥有的 PNG 后清理。128×64，透明、红色、半透明绿色正确。交互站负向检查已拒绝，未打开用户剪贴板。
- 类型、lint、Vitest 198、Rust 11、cargo fmt、前端构建通过。旧断言依赖复制失败后区域重置，已改为明确验恢复值，Edge 重试和复制 10/10。此前桌面目标占用报 5；重试构建与 Edge 分片在后台以 4294967295 中断，勿把部分日志计入通过数。
- 已取得 G 只读复现：忙时拖放延迟加载、跨项目粘贴突破项目包限制、半透明序号缓冲丢失未检查。依次补回归修复，复核 F、E 结论，最终前台跑检查和桌面副本，更新说明和交接。

## Phase 4 · 剪贴板隔离定位（14:52）

- `main` 接手 `1d777f9`，未推送。暂存区已有 `main.tsx`、`model.ts`、`native/clipboard{,.test}.ts`、`style.css`、`ui/{ExportDialog,navigation}.tsx` 七个文件；另有未跟踪 `tests/export-retry.spec.ts` 和两个 `scripts/smoke-clipboard-windows.*`。本次只提交接手记录。
- 已核实旧 Edge 三片的 `.last-run.json` 全是 passed，14:50 已启动新 Edge、Tauri，留意 `.tools/phase4-fixed-*`。不要重跑旧版。F 在 `.tools/phase4-resume-f` 独立验交互，G 只读检查异常及选择导出。会话工具提供 general/explore，无并发数查询，使用默认模型同时两人。
- 运行本机 `.tools/phase4-e/desktop_probe.py`，非交互站私有桌面上枚举到编辑器及浏览器父子窗口，跨进程 `GetThreadDesktop` 报 5。未读写剪贴板。接下来脚本用显式桌面句柄核对真实窗口及进程归属，失败仍须终止；读回尺寸与三个像素后再验收。最终开发版、说明、审查仍待处理。

## Phase 4 · 三格式和恢复通过，剪贴板隔离验证中（14:46）

- `main` 本次接手 `0ca8b69`，续接文档 `de85020`，未推送。保留旧工作树。在途文件 `scripts/smoke-clipboard-windows.py`、同名 `.mjs` 尚未提交。
- 已本地提交 `654846e`（原生）和 `138ec6a`（功能、UI、测试与脚本），本次更新为文档提交。`src/export/image.ts`、`src/native/clipboard.ts` 与 `src/ui/ExportDialog.tsx` 复用 `drawProject`、原范围和预算。取消/失败无文档修改。
- 上轮类型、lint、Vitest 197/197、Rust 11/11、前端构建、Edge 格式 5/5 与复制及失败 3/3 通过。旧后台任务已退出，`test-results` 无最终记录。`src-tauri/target/release/pixel-studio.exe` 更新于 14:37:23，23,094,617 字节，暂无上轮构建退出记录。
- 单进程全量再次中断。改用 `pnpm.cmd e2e --workers=2 --shard=N/3 --reporter=list --output=.tools/phase4-edge-N`，三个 `.last-run.json` 均 passed，51+48+46=145。`.tools/phase4-native.log`、`phase4-4k.log`、`phase4-recovery.log` 记录六个桌面文件、4K 及强退恢复通过。F 额外验证真实 8K 与质量两端。`phase4-build.log` 显示成功生成 exe，合并 stderr 的 PowerShell 管道返回 1，最终构建用 cmd 记录原始退出码。
- 下一项：普通用户创建自定义名称的窗口站失败（5），系统分配的非交互站可用。`GetThreadDesktop` 未能定位测试浏览器，脚本在写入前退出。保留隔离校验，验证 Win32 读回、G 审查及最终桌面程序。未验远端、签名、安装包及极限内存。

## Phase 4 · 区域与选中对象 PNG 已验收

- `main` 接手基线 `04abfab`，原生替换 `2b61e5d`、功能 `a34f1dd`、桌面脚本 `739c86b`。本次文档随检查点提交，未推送。原 `.tools/png-area`（`feature/png-area`，`47881d8`）的 13 个未提交文件保留，已在主线整合修订，不要覆盖回去。开发版 `.tools/PixelStudio-Area-a34f1dd/pixel-studio.exe`。
- `src/export/selection.ts` 仅按实际选中项合并画板内外框，组内文字不会带出同组图片。`geometry.ts` 留边矩形按整像素裁切，箭头和细线按绘制轮廓计算。未选中的遮挡层会被排除，同图放大边缘会插值，敏感内容应使用原图纯色打码。
- 已运行类型、lint、Vitest 192/192、Edge 137/137、Rust 8/8、前端与桌面构建，WebView2 4K、强退恢复、系统对话框落盘两张 PNG 及解码均通过。F、G、E 分工及复验见[进度](PROGRESS.md)和[验收](TESTING.md)。保留主包体积警告，未验证极限内存、远端和安装包。
- 下一步沿用范围及预算，加入 JPEG 白底、WebP 透明、质量和系统图片剪贴板。验证下载及原生文件签名、解码透明度、质量传递、权限失败、脱敏与历史，保留 Ctrl+E。

## 上批倍率验收

- 本轮基线 d22634b，恢复阶段交接 5938ad2。最终代码与测试 81c7527，随后是交接文档提交。仅本地提交。最新开发版 .tools/PixelStudio-Sized-81c7527/pixel-studio.exe。
- 文件菜单「PNG 导出设置」支持 0.5×、1×、2×、4× 及整数宽高，默认保持比例。关闭比例锁定会按指定宽高拉伸。现有 1× 即时导出及 Ctrl+E 沿用。离屏基于原图合成，边长上限 8192、总像素 33554432。装饰阴影模糊在非等比时仍为各轴统一近似。
- 最终类型、ESLint、Vitest 179/179、Edge 126/126、Rust 5/5、Tauri 构建及 WebView2 恢复和倍率冒烟全部通过。Windows 倍率冒烟截获隔离测试的原生保存载荷，未弹出额外保存窗。未验证远程 CI、安装包、极限尺寸内存压力。保留构建体积警告。
- toneui 负责独立工作树的导出界面，toneqa 独立像素用例，tonereview 发现非等比旋转文字阴影缩放错误并复验，主线修正并补半透明序号分辨率。并行交接带入的关闭竞态、Worker 超时与草稿回滚改动已保留并验收。
- 下一次本地接力为 2026-12-28 18:54:20 北京时间。按 PRODUCT §5.10 完成区域和选中对象导出，验证裁切、画外内容、透明、打码、不同倍率及视口独立性；再做 JPEG/WebP 质量和系统剪贴板。

## 恢复阶段记录


- D:/PixelStudio main，基线 d22634b。本机复验接手的未提交实现。裁剪修复 d610cd8、恢复 67ece58、测试同步 381fe05。随后提交文档，未推送。独立 Windows 开发版 .tools/PixelStudio-Recovery-67ece58/pixel-studio.exe。
- 恢复由 src/project 下 Worker、IndexedDB 和 Web Lock 实现。连接超时 10 秒，事务超时 15 秒并中止。草稿含原图，恢复保留未保存状态且清除原授权，只在同配置可见。
- 类型、lint、173 项 Vitest、5 项 Rust、前端与 Tauri 构建、普通 4K 和隔离 WebView2 强制重启冒烟通过。独立 Edge 恢复 10/10。首轮全量 118/120，标记用例遇热重载，取色用例未等待检查草稿结束，两套定向复验 9/9。未验证远端、安装包或长期大文件压力。
- toneqa 独立复核 Edge 和超时用例，tonereview 查出卡住的存储请求并核对窗口互斥，project_native 复核并运行隔离重启脚本。主线实现超时、集成、全量和交接。关闭时持久删除失败会提示并保留窗口，草稿继续可用。
- 下一步复用 drawProject 离屏变换实现原尺寸、倍率与精确尺寸，保持旧快捷导出、透明度、裁切、视口独立并校验输出边长与像素预算。再处理 JPEG、WebP 和剪贴板。按 AGENTS 验收。

[会话交接](../HANDOFF.md) · [路线图](ROADMAP.md) · [测试](TESTING.md)
