# Pixel Studio 2.0 检查点 · 2026-12-29 · 2C 存档专项通过

[工程交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md) · [报告 19](../速读报告/2026-12-29-19-素材清单与旧项目.md)

## 当前现场

- 12:55 `main` 续接记录 `79b5582`，未推送。`core/references.ts`、`assets` 与 `project` 变动随本记录提交；存档 52/52、类型和局部 Lint 通过。初版 Edge 2 项通过。`copyLayers.ts`、store、视图、剪贴板及测试待提交。主线独占集成、Git、Edge、桌面；三名默认 general 并行：F 独立测试（`tests/reference-boundary.test.ts`、`src/native/clipboard.test.ts`），G 存档只读，B/C 审查后负责 `engine.ts`、`LayerPanel.tsx`、`navigation.tsx`。可用 general/explore，Pirten 两个聊天模型，未公开硬并发上限。
- `main` 2A `a9dd789`，2B 暂存的 34 个文件已提交 `ce17bce`，验收记录随本检查点提交，未推送。原 PDF 与 Python 缓存不纳入。此前类型、Lint、单测 258、Edge 专项 11、前端构建（838.15 kB 有提示）、Rust fmt 和 11 项、Python 模拟 15 项通过。本轮 Edge 208/208、Tauri 和隔离 WebView2 通过，含新增的超长文字与原选区替换。中断的分片与桌面重跑已完成，见 TESTING。A、B/C、E 三名默认 general 已只读核对 2C，主线独占 Git、Edge、构建和桌面；无公开硬并发上限。
- 2C 下一步见交接 D。主线已动单成员打码、组级全选和剪切预检；待补混合组的实际手势和 Delete 断言、整批错误处理。保留 V1 结构和原有区域作用域。
- [阶段 1](PHASE1.md) 已验收：最终 Edge 30 文件 194 项、Tauri `--no-bundle`、隔离 WebView2 冒烟通过，主 JS 835.45 kB 有大小提示。上一轮类型、Lint、单测 216、Rust fmt 和 11 项、Python 模拟 15 项通过。无需重复 1F 复现、清单或第四片。Edge 按 `TESTING` 的方案前台独立运行。
- general/explore 可用，Pirten 两个聊天模型。上一轮 2B 分工：G 只读审查事务和存档，B/C 只读分析画布和控件，F 只写 `tests/budget-size.test.ts`。

## 下一步与风险

- F/G 复现紧凑 V1 撤销后的草稿失败，G 发现 4 MiB 项目单层/组解锁失败，B/C 查出剪切误报和文字选区问题。主线复现并修复，F 复验。`compactManifests` 仅保留特殊项目原清单副本，原快照可手动或通过 Worker 保存；新编辑始终按规范字节判断。剪切预检先于剪贴板写入。下一步见[交接](../HANDOFF.md)。
- 引用重映射在验，独立打码与版本迁移尚未实现；项目和草稿含原图，选中导出排除未选遮挡。
- 未验大项目渲染压力、真实多屏 DPI、完整中文 IME、物理长按及真实系统剪切、安装/卸载、签名、远端 CI。历史 `.tools/PixelStudio-Export-51fec7b` 保留。勿改用户剪贴板、旧工作树、原 PDF。Windows 用 `pnpm.cmd`，Playwright 自动启用 1420。
