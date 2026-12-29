# Pixel Studio 2.0 检查点 · 2026-12-29 · 阶段 1 已验收，2A 用例已复现

[工程交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md) · [报告 09](../速读报告/2026-12-29-09-桌面验收与新增超限复现.md)

## 当前现场

- `main`，接手 `4964901`，1F 实际在暂存区，核实 22 文件后提交 `4202fac`。Edge 记录 `649c8a1`、`a05813e`。本次验收记录单独提交，未推送；`tests/layer-budget.test.ts` 为在途 2A 用例，原 PDF 未跟踪。旧交接见 `git show a05813e:docs/CHECKPOINT.md`。
- [阶段 1](PHASE1.md) 已验收：最终 Edge 30 文件 194 项、Tauri `--no-bundle`、隔离 WebView2 冒烟通过，主 JS 835.45 kB 有大小提示。上一轮类型、Lint、单测 216、Rust fmt 和 11 项、Python 模拟 15 项通过。无需重复 1F 复现、清单或第四片。Edge 按 `TESTING` 的方案前台独立运行。
- 工具支持 general/explore，Pirten 两个聊天模型，未公开硬并发上限与客户端请求路径。默认 general 三名只读并行：A 实测核心六条路径，B/C 核对预览与焦点，E 查导入与资源；F 只写新增 `tests/layer-budget.test.ts`，修前 16 项均失败。主线独占其余代码、文档、Edge、桌面与 Git。

## 下一步与风险

- 2A 按[交接](../HANDOFF.md)改追加入口。A 核查 10,000 层、UTF-8 4 MiB、ZIP 含目录 256 MiB、当前最多 1,025 素材（加清单 1,026 项），多副本共用原件。B/C 提醒失败后别发聚焦或回选；E 提醒导入 `finally` 回收、合成外部图片粘贴也应在解码前检查批量上限。验收看新测、实际提示、历史与旧项目保存。
- 单改原层也可能超限，另列处理。独立打码、引用重映射与版本迁移尚未实现；项目和草稿含原图，选中导出排除未选遮挡。
- 未验大项目渲染压力、真实多屏 DPI、完整中文 IME、物理长按及真实系统剪切、安装/卸载、签名、远端 CI。历史 `.tools/PixelStudio-Export-51fec7b` 保留。勿改用户剪贴板、旧工作树、原 PDF。Windows 用 `pnpm.cmd`，Playwright 自动启用 1420。
