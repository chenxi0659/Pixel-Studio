# Pixel Studio 接手检查点 · 2026-12-28

**Phase 4 项目文件、保存、另存为和打开已验收。** 下一小阶段是自动保存和异常恢复，之后处理倍率、编码和剪贴板导出。当前图片导出为 1× PNG。

## 恢复现场

- Windows 本机 D:/PixelStudio，main。开工基线 f50b0b8，开工工作区干净，代码及测试截至 d83a2a1，随后为交接文档提交。仅本地提交，远端跟踪基线 6d61588。旧交接见 git show f50b0b8:docs/CHECKPOINT.md。
- 先核对 git status -sb 和 git log -1 --oneline，再读 [协作规范](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 与 [产品](PRODUCT.md) §5.11。
- Node 24、pnpm.cmd 12.16.1、Rust GNU 1.100.1。PowerShell PATH 加入 $HOME/.cargo/bin。Playwright 共用 localhost:1420。开发版 .tools/PixelStudio-Project-d83a2a1/pixel-studio.exe 附同目录 WebView2Loader.dll。

## 已交付

- Windows 原生打开、保存、另存为，文件菜单和 Ctrl+O、Ctrl+S、Ctrl+Shift+S。保存用同目录临时文件换入，原生成功返回后标记保存点。重开清历史，取消和损坏项目保留当前编辑。浏览器提供文件选择和下载，下载后保留未保存标记。
- src/project/archive.ts 为受限 ZIP STORE V1，src/project/index.ts 与 schema.ts 处理版本、资源和图层验证。包大小上限 256 MiB，清单 4 MiB，单图 64 MiB。同内容去重，保留原图。项目文件包含打码前素材，分享打码结果请导出 PNG。
- src/assets/index.ts 暂存校验、解码及跨项目文件名，全部成功后注册。src/core/store.ts 维护已保存快照。src/native/project.ts 与 src-tauri/src/project.rs 管理本地文件对话框及窄授权。
- 四个并发槽含主线。project_archive、project_native、toneui 分别用独立工作树交付 ZIP、桌面对话框和菜单，toneqa 提供独立 Edge 测试，tonereview 只读审查。主线修复素材文件名串用、浏览器拒绝下载时错误清除脏状态、过窄清单字段限制。分支代码已合入。

## 实测与限制

- 类型、ESLint、Vitest 131/131、Edge 108/108、前端构建、Rust 5/5、Tauri 无安装包构建、WebView2 4K 冒烟通过。真实系统对话框在隔离文件上完成另存、覆盖、重开和取消。首次 UIAutomation Invoke 未完成确认，改用定向 HWND 后通过。
- ZIP V1 未生成可选缩略图。项目打开时需在内存中暂存新素材，旧项目与新项目解码总量仍受共享内存预算约束。主 JS 分块体积警告仍在。未验证远程 CI、安装包、超大项目的长期内存压力。详见 [测试](TESTING.md)。

## 下一步与验收

使用同一项目编解码设计本地自动草稿。IndexedDB 单条事务保存完整 .pixproj 的 Blob、版本、显示名和时间，写成功以事务完成为准。后台单飞、去抖加最大等待，编码前同步抓取引用素材 File 或使用素材租约，避免在飞编码与资源回收冲突。按所有权序列化写入与清理，取消/失败保持最后可用草稿。显式恢复为未保存文档，清除原文件授权，坏草稿不替换当前项目。正常保存落盘或明确丢弃后才清理，浏览器下载不应清草稿。用同一浏览器/WebView2 profile 强制结束再重启，验证恢复像素、草稿损坏/存储额度、过期写入、退出与取消关闭。

下一次本地接力已设置为北京时间 2026-12-28 13:46:11。
