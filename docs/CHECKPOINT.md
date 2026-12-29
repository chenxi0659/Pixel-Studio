# Pixel Studio 2.0 检查点 · 2026-12-29 · 2D 全量 78/228，接第 3 片

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 32](../速读报告/2026-12-29-32-迁移全量前两片.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 代码与进度

- `main` 接手基线 `8c2d603`，阶段 1 `4202fac`、2A `a9dd789`、2B `ce17bce`、2C `fa857e9` 已验收。2D 迁移核心 `0c03fba`，Edge 新用例和复现 `0e45722`，修复 `58091e8`，此后仅文档，未推送。原 PDF、`scripts/__pycache__/` 未跟踪，勿加。保留旧工作树与 `.tools/PixelStudio-Export-51fec7b`。
- 已核对 general/explore、Pirten 两个聊天模型，未公开并发硬上限。两个默认 general 在共享目录只读并行：F 复验版本、紧凑清单和预算，G 审查失败状态、草稿与资源。报告 30 的问题均已处理。主线独占源码、文档、Git、Edge 和桌面，无需重派或重做 2C。
- `schema.ts` 只接收 V1/V2，`manifest.ts` 只接收清单与文档同版，`prepareProject` 在发布前校验迁移、引用与规范化预算。`pack.ts` 只在原快照允许验证过的紧凑 V1 超限回退；`encodeProject` 不再强改未知版本。`draftStorage.ts` 保留读回的版本以便失败回滚，`autosave.ts` 正常写 V2。`main.tsx` 只在任务中引用变更或导入后回收，失败也处理。
- 修前 Edge 3/4、0/1，三文件 Vitest 48/57；修后 `migration` + `import-budget` 11/11，全量单测 37 文件 327/327、类型、Lint、前端构建（主 JS 843.27 kB 有体积提示）、Rust fmt、11 项与 Python 模拟 15 项通过。完整命令见 [TESTING](TESTING.md)。

## 下一步与风险

1. Edge 清单 36 文件 228 项，`.tools/2d-qa-1` 和 `-2` 共 78 项通过，接第 3 片。已核对 `--list` 六片 43+35+45+34+34+37。按[交接](../HANDOFF.md)命令前台依次运行，不计中断输出。
2. 接 Tauri `--no-bundle` 和隔离 WebView2；`scripts/smoke-windows.mjs` 增加由实际三层草稿构造 V1、原样恢复和再编辑后写 V2 的断言。桌面仍待实测。
3. 后续独立打码层与树形列表另排。旧版不读 V2，项目与草稿含原图。未验物理触控、真实系统剪切、完整中文 IME、多屏 DPI、大项目压力、安装卸载、签名、远端 CI。勿触碰用户剪贴板。
