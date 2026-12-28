# Pixel Studio 2.0 检查点 · 2026-12-28

[工程交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [矩阵](UPGRADE_MATRIX.md) · [阶段 1](PHASE1.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 当前现场

- `main@29e73a5`，应用 `f9660a7` 本地未推送，1A 提示验收；F 独占 1B 的 `tests/editor.spec.ts` 未提交，原 PDF 未跟踪。两名默认 general，F 实测和 G 独立审查都复现键鼠竞争；主线落地单一计时器及回归，复审后分开处理焦点和待显示目标。F 独立复验。Edge 163、Vitest 200、Rust 11、类型、Lint、fmt、前端和桌面构建通过。进程退出 4294967295 后均已完整重跑；[证据](TESTING.md)。1B 旧版 2/4 失败符合预期，[报告 24](../速读报告/2026-12-28-24-提示验收与入口复现.md)。

### 首审历史

- `main@02b43fc` 接手，应用代码 `51fec7b`。`81f969b` 记录长期方案及开工，Git 中方案与原文件 blob 一致（含 CRLF），原 PDF 仍未跟踪。此次仅提交审查文档，运行时代码未动。无其他在途修改；仅本地，无推送或发布。旧版交接和压力测试要求可查 `git show 02b43fc:docs/CHECKPOINT.md`。
- 本次首审完成。A 核心核对选择、组与历史；B 画布检查变换、图层与清单上限；C 界面在独立 Edge 页复现提示挡点击、标签重置和重复建字；E 原生核查文件权限、草稿锁与单实例差距。四名默认 general 并行，只读隔离；主线核对实际源码，复跑测试和 10,001 层保存探针，独占文档与提交。支持 general/explore，硬并发上限未公开。OpenCode / Pirten，未主动压缩或切换模型，客户端路径不可核实。
- 本轮基线：类型、Lint、Vitest 200、Edge 五片 158、Rust 11、fmt、Python 15、前端及 Tauri `--no-bundle` 构建通过。部分进程退出 4294967295，重跑完整通过；优先前台独立分片，每片两 worker、独立输出目录，勿修改运行中 Vite 源码。详见 [TESTING](TESTING.md)。历史原生六文件、强退恢复、系统 PNG 读回见该文档旧版记录。

## 待处理与风险

- 按 [PHASE1](PHASE1.md) 继续 1B、1C。小窗滚动导致关提示、帮助关闭后焦点回 body 为旧行为，另行评估。
- 10,000 层项目复制后超限，撤销可恢复；阶段 2 统一新增事务预算后再做新对象。`Project.version=1` 只有四个内容分支，引用遍历仅顶层 `assetId`，打码保留原图，选中导出排除未选遮挡。预设拆分需合成内部矩阵，勿用 `fullFrame` 代替。详情见矩阵。
- 未验新版大项目压力、真实多屏 DPI、完整中文输入法、安装/卸载、签名、远端 CI。历史 `.tools/PixelStudio-Export-51fec7b` 与 `WebView2Loader.dll` 保留；不要清理旧工作树或使用用户剪贴板。复用已确认的 localhost:1420，PowerShell 用 `pnpm.cmd`。
