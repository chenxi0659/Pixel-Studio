# Pixel Studio 2.0 检查点 · 2026-12-29 · 2E 手势与审查

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 39](../速读报告/2026-12-29-39-打码手势与导出风险.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

`main` 基线 `cb9ed5c`，未推送。已接 `engine.ts` 和 9 个旧测试文件，初版交互 3/3，专项单测 21/21。F/G 结束：`privacy-state` 切换选择失败，通用更新可删锁定层；`privacy` 拖动中 Ctrl+E 实际多下载一次（修前测试已写）。B 单独写 `redactionGeometry.ts`、渲染边界和几何测试，E 单独写 `src/native` 剪切回贴和测试。主线接交接 D，代码未提交。以下是此前记录。

`main` 接手 `646dd75` 与 `origin/main` 一致，源码同 `58091e8`；PDF 和 pyc 已跟踪，勿动。`904e03d` 开工，未推送。pnpm 12.16.1，general/explore 可用，Pirten 两个聊天模型，无公开并发上限。四个默认 general 先分析再共享目录隔离写入：A `tests/redaction-budget.test.ts`，B `src/canvas`，C `src/ui` 及其 CSS，E `src/native/clipboard.ts` 和独立单测。主线独占其余代码、Edge、桌面、文档、Git。

本次从 `main` 的 `45fc470` 续接，已确认前轮代码实际落盘，均未提交。`RedactionLayer` 由 `redaction:来源ID:局部ID` 解析，`selectedId` 不扩组。存档沿用紧凑记录，显隐锁定用 `layerState` 和 V2 清单 `redactionLayers:1`。类型检查和 `tests/migration.spec.ts --grep 2E` 2/2 通过。两名默认 general 共享目录只读：F 独立测状态和预算，G 审查交互和导出。按交接 D 接画布引擎、旧测试、预算、交互、全量及桌面，勿重复复现。以下为历史。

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
