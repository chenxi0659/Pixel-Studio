# Pixel Studio 2.0 检查点 · 2026-12-29 · 3E 开发中

[交接](../HANDOFF.md) · [报告 106](../速读报告/2026-12-29-106-临时预览和编辑事务.md) · [阶段 3](PHASE3.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

- `main` `736ffa0` 未推送。创建以 `presetLayers` 在最高来源处合成，编辑按手势起点累计，撤销后按父层重新定位窗口。父级、历史、预算、复制、项目状态与预设几何 72 项及主线 ESLint 通过。B/C/F/E 在编，G 默认 general 独立只读审查；剩余未提交及类型复验见[交接](../HANDOFF.md)。

- `main` `b1e3a47` 领先 5，未推送，六份在途见[交接 B](../HANDOFF.md#b-已完成改动)。父级测试 19/19，`typecheck` 仅缺 store 预设接口；下一步及验收见交接 D。Windows、pnpm.cmd、Node、Cargo、Python 可用，Pirten 两款聊天模型，未列并发上限。按文件隔离四名默认 general：B 画布，C 属性/列表，F 事务单测，E 存档测试。主线负责 store、键盘、菜单、文件入口、集成和验收。

- `main` `818d548` 领先 3、干净未推送。`git diff --exit-code 7b311bb HEAD -- src src-tauri scripts tests package.json pnpm-lock.yaml playwright.config.ts` 无差异。Edge `pixels/privacy/files/ui` 后 324/324。3D 无待复跑项，3E 未动源码。两名只读 explore 已结束。下一步见[交接 D](../HANDOFF.md#d-下一步)。

- `main` `a0d04c8` 干净未推送。应用和测试同 `7b311bb`。`menu/masks/text` 补齐中断项，33 文件 259/324。3E 采用父级白名单、等比缩放后重投影，单选与多选同步禁旋转；尚无开发改动。下一步见[交接 D](../HANDOFF.md#d-下一步)。

- `main` 接手 `2b4affd` 领先本机 `origin/main` 一条、干净，未推送。核实 `7b311bb` 后仅文档。Windows、Node 24.18、pnpm.cmd、Cargo、Python，两款 Pirten 聊天模型，未公布并发上限。两名默认 explore 只读分别分析 3E 父变换和 UI/文件授权，主线做验收。补记三批 76，共 182/324。`context` 宿主中断，接[交接 D](../HANDOFF.md#d-下一步)。

- `main` `a13f738` 干净、未推送，应用与测试同 `7b311bb`。Tauri 默认优化构建通过，EXE `53F587AC…64B98DA4` 未实跑。`.tools/3d-7b311bb-` 的五批 16 文件 106/324，`recovery` 已用 `migrate`、`modes` 补齐。无在途代码。接[交接 D](../HANDOFF.md#d-下一步)，勿重跑双构建或旧 Windows 专项。

- `main` `7b311bb` 领先 91、提交后干净，未推送。`0b05bef` schema 共用 `fitPresetBackground`，F 极值 2/7 → 7/7、独立往返 432；`7b311bb` `composite/render/presetRender/canvas/engine/export/image` 在 JS 合成画板变换后才交给 Canvas。G 复验无阻塞。类型、全量 Lint、15 文件格式、600 单测、前端、Rust fmt 和 24、Python 15 通过。全量 Edge `.tools/3d-7b311bb-` 17/324，接[交接 D](../HANDOFF.md#d-下一步)及桌面构建。无在途分工。报告超过两位时按数值顺延。

- `main` 接手 `a676c8d` 领先 87，原唯一未跟踪的 `tests/preset-render.spec.ts` 与 `src/presetRender.ts` 已入 `2f7270c`，未推送。类型、两文件格式、ESLint 和 Edge 4/4。Windows，Node 24.18、pnpm.cmd、Cargo、Python；两款 Pirten 聊天模型，无公开并发上限。两名默认 general 按文件隔离：G 复核上轮探针及坐标，F 验背景极值、只可增 `tests/preset-background.test.ts`，主线负责业务、集成和验收。未跑本版全量及构建，接[交接 D](../HANDOFF.md#d-下一步)。

- `main` `65da91f` 未推送。主线 `presetRender`、`compositeSurface`、`render`、`canvas` 和 `preset-canvas.spec.ts`，D 仅 `export/selection` 与 `presetSelection.test`。两个 explore 建议背景独立求交、透明度整体施加，已采纳。默认 general 按文件隔离：F 尚未提交 `tests/preset-render.spec.ts`，G 只读及本机 `.tools/3d-g`。类型、格式、局部 ESLint、54+15 单测、Edge 2 通过。F 和主线 `.tools/3d-seam-repro` 3/4，接 [交接 D](../HANDOFF.md#d-下一步) 修小数接缝及全量构建。

- `main` `574d39f` 接手时领先 84、无未提交文件，应用 `092b9c2`、测试 `6bd2a2a` 后仅文档，未推送。3C 逐项复核结束，Edge 317/317，勿重跑。Windows / Node 24.18 / pnpm.cmd / Cargo / Python 3.14，Pirten 两款聊天模型，未公开并发上限。两个默认 explore 分别只读分析预览和导出；3D 尚无开发文件。下一步及验收见[交接](../HANDOFF.md)。

- `main` `489eef2` → `cbe8a36` 补交 91 → `2c575f4`，未推送。已审阅并集成上轮 A 的 `src/core/copyLayers.ts` 和 `src/core/copyPresets.test.ts`、F 的 `tests/preset-archive.test.ts`，两套 59/59，类型、局部 ESLint 和格式通过。旧工作区改动均已入库。桌面 `5e3c27f` 的四组 WebView2 见报告 73–79，无需重跑。
- 本轮 Windows、Node 24.18、pnpm.cmd、Cargo、Python；两款 Pirten 聊天模型，未公开并发上限。并行两名默认 general，按文件隔离：F `tests/preset-history.test.ts` 修前 6/8，主线 `6b55950` 升版合入同一事务，F 复验 8/8；G 只读复核，`092b9c2` 补数组空位和角度限制，G 复验通过。`6bd2a2a` 仅补背景 ±360°。3F 前禁剪切、删除预设。
- `main` `6bd2a2a`，业务源码 `092b9c2`，未推送，无在途开发改动。类型、Lint、八文件格式、584/584、前端构建、Rust fmt 和 24、Python 15、Tauri `-j 3` 通过，EXE `97F758FD…2ADDB61F` 未实跑。Edge `.tools/3c-94-presets.json` 21/317；`storage` 无完整证据不计。接余下 39 文件，勿重复迁移和预设。见 [交接 D](../HANDOFF.md#d-下一步)。
- `e61e106` 后主线 `f10c4fc` 的 `tests/preset-storage.spec.ts`：真实 Worker、IndexedDB、恢复拒绝与打开授权保护 3/3。仅模拟原生 IPC；类型、局部 ESLint 和格式通过。
- Windows，Node 24.18，pnpm.cmd 12.16.1，Cargo、Python、Edge。可用 general/explore、Pirten 两款聊天模型，无公开并发上限。默认模型，按文件隔离。本轮 G 只读复验 3A，F 容量探针后只写 `tests/preset-layouts.test.ts`。主线集成、像素、缩略图、文档及全套验收。
- 3A `a5f31d3`、`23071fd`、`6c4b885`、`69a8ad3` 和 `c39e680`。取整修前 9/12、Edge 0/1，修后两套 32/32、Edge 1/1、局部 Lint 和格式通过。G 复验描边 6、6、4 px 与原四项均通过。未接入 UI 或存档。
- 3B 上轮 C `src/core/presetCatalog.ts`、主线 `src/core/presetLayouts.ts`、F 布局单测、新增 `src/ui/PresetThumbnail.tsx` 和缩略图测试，补 `presetPartition.ts` 权重溢出和测试。22 张漏封面、78 张首项过窄均先红后绿，F/G 无阻塞。横竖方 270 款次和动态 6 组已看。类型、Lint、格式、494 单测、前端构建、Rust 24、Python 15 通过。
- `ee0abfc` 默认优化 Tauri 构建 `-j 3` 通过，EXE `321E616A…83926F14`，未实跑。`main` 接手 `0792609` 干净，`34dc937` 后仍仅文档，未推送。Edge `.tools/preset-final-` 五批 96 加四批 104 加五批 114，42 文件 314/314。与代码基线对照无差异。3A/3B 无待复跑项。
- 上轮两个 explore 分别只读分析 3C 版本与引用。主线 `schema/manifest/pack/budget` 接入按需 V3、单层所有权、全量重算；`prepareProject(bytes,'editor')` 在解码前拒绝 V3，普通项目沿用 V2。六套单测 81、预算 13，原迁移超时已在新版本完整复验通过。
