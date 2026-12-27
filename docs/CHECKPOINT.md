# Pixel Studio 接手检查点 · 2026-12-28

**Phase 3 功能已完成。** 本次接力完成锐化和整图模糊、图片装饰、自动拼图三个子阶段，每段独立验收并提交交接。下一阶段是 Phase 4，优先建立自包含项目文件及保存/打开。当前导出为 1× PNG。

## 恢复现场

- Windows 本机 D:/PixelStudio，main。拼图开工基线 3ef707d，本轮接力开工 4d3dfcd。代码和测试截至 dacc9e1，随后为本轮文档提交。仅本地提交，远端跟踪基线 6d61588。旧检查点见 git show 30c2db5:docs/CHECKPOINT.md 和 git show 3ef707d:docs/CHECKPOINT.md。
- 先核对 git status -sb 和 git log -1 --oneline，再读 [协作规范](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品](PRODUCT.md) §5.11。
- Node 24、pnpm.cmd 12.16.1、Rust GNU 1.100.1。PowerShell PATH 加入 $HOME/.cargo/bin。Playwright 共用 localhost:1420。开发版 .tools/PixelStudio-Collage-dacc9e1/pixel-studio.exe 同目录附 WebView2Loader.dll。

## 已交付

- 自动拼图提供横向等高、纵向等宽、网格和固定九宫格。2–100 张可见、未锁、未成组图片，九宫格最多 9 张。布局按图层顺序、图片保比例，考虑装饰和阴影范围，可选更新画板以及统一圆角、描边、阴影。一次撤销，图层可继续编辑。
- src/core/collage.ts 管几何和边界，store applyCollage 原子提交，src/ui/CollagePanel.tsx 管选项与错误。重复应用无冗余历史。独立审查发现选区变化重置面板，已修复并验证设置与展开状态保留。
- 四个并发槽含主线。detailrender 负责本地独立工作树算法，toneui 负责独立工作树界面，toneqa 仅写主线独立 Edge 测试，tonereview 只读审查。主线负责合同、历史、修复、整合和 WebView2。

## 验证与限制

- 类型、lint、Vitest 111/111、Edge 103/103、前端构建、Rust 1/1、Tauri 无安装包构建和 WebView2 冒烟通过。独立审查通过 84 组装饰拼图几何与画板边缘探针。
- JS 分块体积警告仍存在。超大图长期帧率、系统色盘、触控、安装包、跨屏 DPI 和远端 CI 未验证。详见 [测试](TESTING.md)。

## 下一步与验收

本地接力已设置为北京时间 2026-12-28 08:38:03。进程启动时重新核对额度与最新提交。

Phase 4 第一批先定义版本化 .pixproj 的可靠保存/打开。按 PRODUCT §5.11 用自包含 ZIP，项目 JSON 引用打包原图，磁盘 I/O 走最小 Tauri 授权。先设计清单和资产身份、大小/路径和重复项校验、版本拒绝与迁移、原子保存与打开失败的状态/对象 URL 回收。独立用例验证当前全部图层类型、素材去重、离线往返、坏包拒绝、脏标记和取消对话框。警示项目文件保留打码前原图。后续再推进自动保存、异常恢复、多倍率和多编码。
