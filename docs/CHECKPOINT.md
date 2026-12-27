# Pixel Studio 接手检查点 · 2026-12-27

**Phase 3 图片调整第一批**。已接入亮度、对比度、饱和度。下一小阶段建议按 PRODUCT §5.7 增加曝光、色温和黑白。当前仅导出 1× PNG，关闭前注意编辑项目无法保存。

## 恢复现场

- Windows 本机 D:/PixelStudio，main。开工时工作区干净，基线 55a3528。代码和测试最终提交 2f8dcae，随后为本次文档提交，提交后无待提交开发改动。仅本地提交，未推送。远端跟踪基线 6d61588，保留本机所有未推送阶段。旧检查点见 git show 55a3528:docs/CHECKPOINT.md。
- 运行 git status -sb 和 git log -12 --oneline 核对。阅读 [AGENTS](../AGENTS.md)、[README](../README.md)、[进度](PROGRESS.md)、[架构](ARCHITECTURE.md)、[路线](ROADMAP.md) 和 [产品 §5.7 轻量图片美化](PRODUCT.md)。不要覆盖本地修改。
- Node 24、pnpm.cmd 12.16.1、系统 Rust GNU 1.100.1。PowerShell 可将 $HOME/.cargo/bin 加入 PATH，pnpm.cmd tauri dev 启动。Playwright 共用 localhost:1420，避免并行开多套 runner。共用 node_modules junction 的 worktree 用 node_modules/.bin 下的工具，避免重复安装。
- 新版 .tools/PixelStudio-Tone-2f8dcae/pixel-studio.exe 与 release 哈希一致，同目录附 WebView2Loader.dll。旧版保留。

## 已交付与关键文件

- 单选可见未锁图片，右侧「调整」支持三组滑杆与整数输入，范围 −100% 到 +100%。拖动实时预览，松手一次提交，Esc 或窗口失焦取消。重置可撤销。调整属于图层，副本独立，不修改原始素材。
- 主线负责 src/model.ts、src/adjustments.ts、src/core/store.ts 与集成。文字、调色共用编辑事务，拖回原值或取消不清空重做。tests/adjustments.test.ts 保护历史边界，tests/tone-composite.spec.ts 交叉检查旋转、翻转、蒙版、透明度、遮挡、取色和 PNG。
- 四个并发槽含主线，分批协作。toneimage 在独立 worktree 实现 src/privacy.ts 及缓存测试，先调色再打码。toneui 在独立 worktree 实现 src/ui/AdjustmentPanel.tsx、Inspector 与样式。toneqa 仅写主线 tests/adjustments.spec.ts。tonereview 只读审查，发现拖动中 Tab 或失焦后继续移动会产生多条历史。已合入修复，按住时拦截 Tab，失焦后忽略余下移动直至释放。两条新增回归先失败后通过。两个开发分支均已合入。详见 [决策](DECISIONS.md) 与 [测试](TESTING.md)。

## 验证与限制

- pnpm.cmd typecheck、lint、test（Vitest 91/91）、e2e（Edge 84/84）、build、cargo test --locked（1/1）、pnpm.cmd tauri build --no-bundle 和 Windows WebView2 4K 亮度与撤销验证通过。
- 主 JS 分块超过 500 kB，构建有警告。未测试超大图持续拖动性能、真实切窗、触控、跨屏 DPI、安装包或远端 CI。

## 下一步与验收

先确定曝光单位、色温中点和黑白与饱和度叠加顺序，再扩展原有调整合同、缓存键、面板和重置逻辑。不要修改素材。默认值保持原像素，黑白切换后可恢复原有色彩参数。验证半透明像素、同源副本、裁剪、蒙版、纯色遮挡、取色和 PNG，确保拖动一次撤销、取消保留重做。大图先测连续预览成本，避免每帧同步读取整幅像素。按 AGENTS 执行独立审查、回归和下一份检查点。之后推进锐化、模糊、图片装饰及自动拼图。
