# Pixel Studio 2.0 检查点 · 2026-12-29 · 2E 开工

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 36](../速读报告/2026-12-29-36-独立打码开工.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

`main` 接手 `646dd75` 与 `origin/main` 一致，工作区干净；`git diff --stat 58091e8 HEAD` 已核，无应用改动。原始 PDF 与两个 pyc 现已被既有提交跟踪，勿动。pnpm 12.16.1，general/explore 可用，Pirten 两个聊天模型，无公开并发上限。四个默认 general 共享目录只读分析 A 核心、B 坐标、C 界面、E 复制导出。主线开始补迁移像素与独立选择用例；本次仅记录现场，尚无 2E 验收，未推送。下方为历史状态。

## 代码与进度

- `main` 接手基线 `8c2d603`，阶段 1 `4202fac`、2A `a9dd789`、2B `ce17bce`、2C `fa857e9` 已验收。2D 迁移核心 `0c03fba`，Edge 新用例和复现 `0e45722`，修复 `58091e8`，此后仅文档，未推送。原 PDF、`scripts/__pycache__/` 未跟踪，勿加。保留旧工作树与 `.tools/PixelStudio-Export-51fec7b`。
- 已核对 general/explore、Pirten 两个聊天模型，未公开并发硬上限。两个默认 general 在共享目录只读并行：F 复验版本、紧凑清单和预算，G 审查失败状态、草稿与资源。报告 30 的问题均已处理。主线独占源码、文档、Git、Edge 和桌面，无需重派或重做 2C。
- `schema.ts` 只接收 V1/V2，`manifest.ts` 只接收清单与文档同版，`prepareProject` 在发布前校验迁移、引用与规范化预算。`pack.ts` 只在原快照允许验证过的紧凑 V1 超限回退；`encodeProject` 不再强改未知版本。`draftStorage.ts` 保留读回的版本以便失败回滚，`autosave.ts` 正常写 V2。`main.tsx` 只在任务中引用变更或导入后回收，失败也处理。
- 修前 Edge 3/4、0/1，三文件 Vitest 48/57；修后 `migration` + `import-budget` 11/11，全量单测 37 文件 327/327、类型、Lint、前端构建（主 JS 843.27 kB 有体积提示）、Rust fmt、11 项与 Python 模拟 15 项通过。完整命令见 [TESTING](TESTING.md)。

- `58091e8` Edge 全量 36 文件 228/228。`.tools/2d-qa-1` 至 `-5` 和 `-6-pixels`、`-6-project`、`-6-ui` 均 passed，第六片整片中断的输出未计。全量记录 `c20e547`。
- Tauri `--no-bundle` 与隔离 WebView2 已通过。`scripts/smoke-windows.mjs` 从三层组合的 Worker 草稿构造 V1，重载恢复后原草稿字节与版本保持，组内图层 ID 和顺序保持，移动后新记录、清单与项目均为 V2。核对当前 `src`、`src-tauri`、`tests`、`scripts` 及包文件与 `58091e8` 一致，桌面版 `src-tauri/target/release/pixel-studio.exe`。仅本次文档随交接提交，无在途 2D 代码。

## 下一步与风险

1. 接[交接 D](../HANDOFF.md) 的 2E，先以 `migration.spec.ts` 的真实 PNG 和 `privacy.spec.ts` 固定旧区域随图变换与导出像素。复现当前区域无法独立选择、移动和排序。无源码变化不用重做 2D。
2. [矩阵](UPGRADE_MATRIX.md) 中的打码关联仅为提案，需定稿来源引用、复制与删除、遮挡排序和选中导出安全规则。验证同源副本、同区域 ID、跨组、超容量、存档与撤销；树形列表、右键和样式另排。
3. 旧版不读 V2，项目与草稿含原图。桌面冒烟使用隔离数据和合成事件，未验本轮系统文件对话框落盘、物理触控、真实系统剪切、完整中文 IME、多屏 DPI、大项目压力、安装卸载、签名、远端 CI。勿触碰用户剪贴板。
