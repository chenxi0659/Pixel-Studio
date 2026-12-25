# Phase 2 接手检查点（已归档）

> **2026-12-24 归档：** Phase 2 已完成本地验收并进入 main 验证流程，验收记录见 [PROGRESS.md](PROGRESS.md) 与 [TESTING.md](TESTING.md)。以下为交接时的原始正文，留作历史快照；其中“2/5 通过”“尚未推送”等描述不再代表当前状态。

用户要求优先保存进度以便切换模型。直接在 D:\PixelStudio 的 main 继续，代码提交 68acc6f，Phase 1 基线 origin/main 26c99dd。Phase 2 尚未推送，勿从远端覆盖本地。先读 AGENTS.md、README、PROGRESS、ARCHITECTURE 末节、ROADMAP。下次会话请使用真实子智能体分工，最多三名并行。无需从头开发。

## 第一件事

运行 `pnpm e2e tests/phase2.spec.ts`。本轮最新 2/5 通过，失败 3 项在 tests/phase2.spec.ts 第 129、158、180 行。原日志 p2qa.log、test-results 在本地，未进 Git。三项都在 openImages 后立即按 1 假设进入 100%。内部偏移期望 25 实际 53.097，Alt 位移期望 3 实际 6.372，均对应仍为约 47.1% 适应缩放，翻转裁剪同样依赖该前提。优先检查导入后焦点、busy 及菜单状态。建议在测试中等待 .operation 消失，再点击底栏“实际像素 (1)”按钮并断言 aria-label=缩放比例 显示 100%，随后执行手势。独立测试快捷键 1，必要时修复焦点问题。不要简单放宽像素断言。排查后续拖拽排序断言是否通过。未验证上述推测。

## 已合入 main

- 主智能体维护 src/model.ts、core/store.ts、core/layout.ts、core/crop.ts、core/keys.ts、render.ts、export/png.ts 和入口。归一化未翻转原图裁剪框，中心坐标，旋转后逆推完整图框，预览与 PNG 共用 drawLayer，形状剪切、翻转、内部缩放与偏移。多选历史、组合、分布、锁定、排序、快捷键。
- canvas 分支 p2canvas 8e893f6、c96618e，Fabric 框选、多选等比变换、吸附、裁剪、Ctrl+Alt 内部移动。ui 分支 p2ui 73de8b4，属性、工具、图层管理。native 分支 p2native bfda525，剪贴板事件、内部快照与拖放测试。分支均已合并，不需再合并。
- qa 独立完成 tests/phase2.spec.ts 前两项且均通过。主智能体追加三项手势测试。review 发现混合可见性组合会显示隐藏图、无蒙版仍生效，已禁止混合显隐组合、整组显隐锁定、区分矩形与无蒙版。补充回归后需完整复验。
- 已跑 35 项单元测试通过，原有 6 项 e2e 通过，类型检查、Lint 先前通过。最后变更后尚未完整重跑。剪贴板使用合成事件，未修改用户实际剪贴板。原生拖放仅模拟与浏览器覆盖。组为扁平 groupId，变换等比。导出仍仅 1× PNG，项目保存属于 Phase 4。

## 收尾顺序

1. 主目录 Vite 可能仍在 localhost:1420（本轮 PID 13080，先核实进程）。Playwright 可复用；tauri dev 前确认端口空闲。
2. 验证裁剪、旋转、翻转、蒙版像素、内部拖动、混合显隐、吸附、组锁定及撤销。请独立复核。建议避免在本机实际覆盖用户剪贴板。
3. 运行 pnpm typecheck、pnpm lint、pnpm test、pnpm e2e、pnpm build。当前进程若找不到 cargo，PowerShell 执行 `$env:Path="$HOME/.cargo/bin;$env:Path"`。系统 GNU Rust 1.100.1 已装。运行 `cargo test --locked --manifest-path src-tauri/Cargo.toml`、`pnpm tauri build --no-bundle`、`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe`。勿用 --all-features，ci-smoke 会自动退出。现有 EXE 和 .tools/PixelStudio-Windows 均仍是旧版，成功后再同步 EXE 与 WebView2Loader.dll。
4. 更新 README、PROGRESS、ROADMAP、ARCHITECTURE、TESTING、DECISIONS，归档本检查点。确认 git 状态，按模块提交。之前用户授权连接仓库和远程验证，推送 main 后 GitHub Actions 会在 Windows MSVC 运行约 8–12 分钟，跟到结果，勿发布 Release。
