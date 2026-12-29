# Pixel Studio 2.0 检查点 · 2026-12-29 · 1F 专项通过，待全量

[工程交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [矩阵](UPGRADE_MATRIX.md) · [阶段 1](PHASE1.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 当前现场

- 11:35 `main`，1E `44ec6fa` → 首键测试 `4964901` → 1F 与检查点同提交，未推送，余原 PDF 未跟踪。`selectionAfterRemoval`、`store.remove`、剪切拒写和重复键防护已接入；F 87,656 组和 G 5,000 组独立复验，G 提醒的重复键已红绿验证。类型、Lint、前端、单测 216、Edge 专项 5、Rust 11、fmt、Python 模拟 15 通过。初版桌面冒烟通过，增加重复键后要重建。首片旧版 36/37，窄栏等待修后双跑 10/10。接[报告 06](../速读报告/2026-12-29-06-删除回选与剪切保护.md)，只需全量和最终桌面。

- `main` 基线 `472260e`，本次 1E 与检查点同提交，未推送。31 个 Edge、29 个单测、类型、Lint、前端构建通过。G 两处问题均复现、修复、复核。尚未提交：1F 的四个测试文件和 E 补齐的 1E/1F 桌面脚本；PDF 未跟踪。接 `selection.ts`、`store.remove`，沿用 `clipboard.ts` 成功剪切入口。A 建议按实际删除交集判断是否回选，F 提醒组内与锁定历史边界。[报告 05](../速读报告/2026-12-29-05-统一绘制专项通过.md)。

- `main@ec9ad72` 领先远端 15，未推送。接手发现 1E 实现、测试、说明及 1F 测试均已有未提交改动，另有未跟踪绘制组件、测试和原 PDF。类型与 Lint 通过，绘制首键待复验，1F 修前 5 项失败。见[报告 04](../速读报告/2026-12-29-04-绘制联调与删除复现.md)。本轮 general 四名按文件隔离：F 验删除单测，G 只读审查，A 核对事务，E 仅写桌面冒烟；主线独占产品代码、文档、Edge、Git。工具提供 general/explore、Pirten 两个聊天模型，未公开硬并发上限。以下为历史。

- 11:15 `main` 基线 `70a7399`，1D 与此记录一起提交、未推送；余 `tests/drawing-tools.spec.ts` 与原 PDF 未跟踪。文字落点边界、帮助和框选打断修复，隔离重开 14/14、文字新旧 27/27、Vitest 205、类型、Lint、前端构建通过。[报告 03](../速读报告/2026-12-29-03-文字落点与三处打断.md)。F、G 结果已纳入；1E 旧版 0/2，无需重测。阶段全量和桌面留到 1F 后。以下按时间倒序。

- 11:10 接手 `main@1ce600e`，未推送；1D 已暂存 21 文件，另有 3 条文字用例增量、两条 1E 用例和原 PDF。已开 Edge 对照，见[报告 02](../速读报告/2026-12-29-02-接手补测清单.md)。本轮 general 四名按文件隔离：F 跑文字单测、G 只读复核边界、C 分析绘制 UI、A 核对删除和剪切；主线独占 Git、文档和 Edge。general/explore 可用，Pirten 两个聊天模型，并发上限与客户端路径未公开。以下为历史。

- `main@418d62a`，未推送。1D 运行时代码、测试、说明和冒烟脚本已在工作区，原 PDF 未跟踪。Vitest 205、类型和 Lint 通过，Edge 首轮 37/38，失败快照确认自动恢复框拦截重开，已隔离浏览器配置待重跑。[报告 01](../速读报告/2026-12-29-01-落点联调与草稿隔离.md)。工具显示 general/explore、Pirten 两个聊天模型，未公开并发上限；本轮四个默认 general 分别做 F 边界实测、G 独立审查、C 界面与 A 删除分析；主线统一代码、文档和提交。下方为历史。

- 23:52 `main@453496e`，1D 核心、测试、文档未提交，未推送。`model`、`core/store`、`core/keys` 和六个旧测试文件已改，F 新增文字专项。B/C 分别在画布、界面实现，先核对差异。旧版两条单测和 Edge 五项已复现；当前 `pnpm.cmd test` 202/202，定向 ESLint 通过。联调命令见 [HANDOFF](../HANDOFF.md)，无需重跑旧行为。[报告 28](../速读报告/2026-12-28-28-文字落点核心.md)。

- `main@f9d1114`（1C 文档补充），领先远端 10 个提交。接手时仅原始 PDF 未跟踪，未推送。已查 `keys`、`store.addText`、`EditorShell`、`engine` 与 1420（Vite）；1D 新测试和开发在途，尚未验收，见[报告 27](../速读报告/2026-12-28-27-文字落点接手.md)。工具提供 general/explore、Pirten 两个聊天模型，未公开硬并发上限。本轮默认 general 四名：B/C/E 先只读分析，F 独占新增 `tests/text-placement.spec.ts`；主线独占模型、核心、旧用例、文档与提交。

### 已验收的 1C

- 分支 `main`，功能提交 `ce120af`（`feat(ui): preserve image tabs across temporary tools`），文档收口提交 `c8b761f`，均已提交、未推送；工作区当前仅保留根目录原 PDF 未跟踪且未改动。1C 运行时代码、回归测试、冒烟脚本和阶段文档已纳入本轮两个提交。
- 1C 已完成：`EditorShell` 持有 UI-only 的当前图片 ID/`ImageTab`，`Inspector` 与 `LayerProperties` 受控传递；临时工具及侧栏折叠不丢标签，换图和 `loadProject/reset` 清空选择后重置为“变换”。未给整个 Inspector、侧栏或 LayerPanel 加 key。
- `tests/project.spec.ts` 现有项目回归加 1C 共 14/14。Edge 全量按前台串行文件拆分 176/176；并行整片尝试在无断言错误输出时出现宿主退出码 `4294967295`，不计入结果。`pnpm.cmd typecheck`、`lint`、`test` 200/200、`build`、Rust fmt、Rust 11/11、Tauri `--no-bundle` 前台重跑和 WebView2 冒烟通过。见[报告 26](../速读报告/2026-12-28-26-临时工具标签验收.md)与[TESTING](TESTING.md)。

### 首审历史

- `main@02b43fc` 接手，应用代码 `51fec7b`。`81f969b` 记录长期方案及开工，Git 中方案与原文件 blob 一致（含 CRLF），原 PDF 仍未跟踪。此次仅提交审查文档，运行时代码未动。无其他在途修改；仅本地，无推送或发布。旧版交接和压力测试要求可查 `git show 02b43fc:docs/CHECKPOINT.md`。
- 本次首审完成。A 核心核对选择、组与历史；B 画布检查变换、图层与清单上限；C 界面在独立 Edge 页复现提示挡点击、标签重置和重复建字；E 原生核查文件权限、草稿锁与单实例差距。四名默认 general 并行，只读隔离；主线核对实际源码，复跑测试和 10,001 层保存探针，独占文档与提交。支持 general/explore，硬并发上限未公开。OpenCode / Pirten，未主动压缩或切换模型，客户端路径不可核实。
- 本轮基线：类型、Lint、Vitest 200、Edge 五片 158、Rust 11、fmt、Python 15、前端及 Tauri `--no-bundle` 构建通过。部分进程退出 4294967295，重跑完整通过；优先前台独立分片，每片两 worker、独立输出目录，勿修改运行中 Vite 源码。详见 [TESTING](TESTING.md)。历史原生六文件、强退恢复、系统 PNG 读回见该文档旧版记录。

## 待处理与风险

- 按 [PHASE1](PHASE1.md) 进行阶段全量、桌面复验。1A–F 已通过专项。
- Windows Edge/Tauri 宿主偶发 `4294967295`；应以前台串行结果为准。Vite 主 JS 832.65 kB，保留构建提示。小窗滚动导致关提示、帮助关闭后焦点回 body 为旧行为，另行评估。
- 10,000 层项目复制后超限，撤销可恢复；阶段 2 统一新增事务预算后再做新对象。`Project.version=1` 只有四个内容分支，引用遍历仅顶层 `assetId`，打码保留原图，选中导出排除未选遮挡。预设拆分需合成内部矩阵，勿用 `fullFrame` 代替。详情见矩阵。
- 未验新版大项目压力、真实多屏 DPI、完整中文输入法、安装/卸载、签名、远端 CI。历史 `.tools/PixelStudio-Export-51fec7b` 与 `WebView2Loader.dll` 保留；不要清理旧工作树或使用用户剪贴板。复用已确认的 localhost:1420，PowerShell 用 `pnpm.cmd`。
