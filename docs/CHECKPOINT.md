# Pixel Studio 接手检查点 · 2026-12-25

**Phase 3 进行中：单图打码与可编辑文字图层两个小阶段已完成本地验收与 GitHub Actions 验证。下一小阶段建议做箭头与基础标注；不要重复实现文字，也不要进入 Phase 4。**

## 恢复现场

- 日期：2026-12-25；Windows 本机 `D:\PixelStudio`，分支 `main`。
- 代码基线：`1289c31`（本轮最终代码和测试；在 `b9972b8` 基础上只改 tests/phase3-text.spec.ts 的阴影阈值断言）。本轮提交为 `789fc83` feat(text): 可编辑文字实现、`889a5f0` test(text): 9 条单测、`b9972b8` test(text): 12+7 条独立 e2e、`1289c31` test(text): 阴影阈值修复、`65ee5d6` docs(text): 验收文档。上一交接为 `b9ac997`（打码阶段）。
- 已推送 `origin/main` 至 `1289c31`；随后只有 docs-only 提交，不改代码。开工先用 `git status -sb`、`git log -8 --oneline` 核对；不要用远端旧版本覆盖本地。工作区应干净。
- 工具：Node 24、pnpm 12.16.1、系统 Rust GNU 1.100.1。PowerShell 中请用 `pnpm.cmd`。`pnpm e2e` 会自动在 localhost:1420 起停 Vite。
- `.tools/PixelStudio-Windows` 已同步本轮最终 EXE 与 WebView2Loader.dll；`.tools` 不入 Git。
- 本文件是固定入口；上一版打码检查点可在 `b9ac997` 的 Git 历史查看，Phase 2 旧检查点为 [CHECKPOINT-phase2.md](CHECKPOINT-phase2.md)。

## 当前已完成

- 单图打码（2026-12-25 上一小阶段）：矩形/自由笔区域，纯色/马赛克/模糊，区域参数修改与删除，原图归一化坐标跟随变换，裁剪预览与导出共用处理，缩略图改盾牌。由前一轮已提交的 `66c6957` 等提交带入，本检查点不重复实现。
- 可编辑文字图层（本轮）：T / Rail / 图层面板添加默认文字，自动选中并聚焦属性；textarea 输入、字体/字号/颜色、粗斜体下划线、左中右对齐、行距、背景、描边、阴影；移动、角点缩放同步字号、内部复制、排序、锁定、显隐、组合、撤销重做；不参与裁剪/打码。预览与 1× PNG 共用 `drawTextBody`。
- 文字合同在 `src/model.ts`：`TextData`、`Layer.text?`、`Layer.assetId?`、`Editor.textFocus` 与 addText/setText/beginTextEdit/updateTextDraft/endTextEdit/requestTextEdit/consumeTextFocus。`src/text.ts` 负责 normalize、TextMetrics ink 布局、CTM-aware shadow 与绘制。
- 组内编辑：成组文字双击会临时单成员选中（groupId 保留），TextPanel 顶部有组内编辑提示：位置/旋转/不透明度仅该成员，方向键、复制、删除、排序、对齐、层级移动与画布拖动仍整组。整组选择辅助在 `src/core/selection.ts::expandGroupSelection`。
- UI：`src/ui/TextPanel.tsx` 提供文字属性（25 个唯一 aria-label、禁用未启用颜色、锁定提示），Inspector / LayerPanel / navigation / editor.css 已接线；文字层显示 Type 图标而非内容缩略图。

## 实际测试与结果

- `pnpm.cmd typecheck`、`pnpm.cmd lint` 通过；Vitest 50/50（9 文件），新增 tests/text.test.ts 9 条。
- `pnpm.cmd e2e` 49/49（1 worker，1.3 m），其中 phase3-text.spec.ts 12/12（GPU 30.2 s，`--disable-gpu` 32.8 s）、phase3-regressions.spec.ts 7/7，既有 editor 5、opaque 2、phase2-independent 9、phase2 9、png 1、privacy 4 全过。日志：`.tools/final-e2e-4.log`。
- `pnpm.cmd build` 通过：index-CEtQmqTt.js 744.87 kB（gzip 236.99）、index-B53Ctrs7.css 24.66 kB（gzip 6.31）；仍有 >500 kB 提示。
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` 1/1；`pnpm.cmd tauri build --no-bundle` 成功，EXE 22,895,266 字节（2026-12-25 11:00:31），SHA-256 `1404A3ECF07C0A75783E4AC7DD0342656E4A8058522CDCC8C49D4EB700C02313`；WebView2Loader.dll 160,880 字节，SHA-256 `86545B66CDB0603BC26B626FB9AD610CB6E71F28D468F5EA66DF23B03DDA96D5`。
- `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 退出 0：WebView2 载入编辑器并切换 3840×2160。`.tools/PixelStudio-Windows` 的 EXE 哈希与 release 一致。
- GitHub Actions：[run 51716560083](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51716560083)（head `1289c31`）全部步骤 success（含 49 条 e2e、Windows 构建与 WebView2 启动；job 完成于 03:31:03Z）；首次 run [51713793436](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51713793436)（b9972b8）49 条 e2e 48 passed / 1 failed，唯一失败为软件栅格阴影纯紫阈值 368<500（非产品缺陷；QA task-12 用 `--disable-gpu` 精确复现），改 near8 阴影计数 + 无阴影基线 + 质心/右边界断言后 CI 重跑通过，详见 TESTING。
- 测试注意：`pnpm e2e` 共用 1420，不要同时跑两套 Playwright/Vite。PowerShell 的 `Tee-Object`/管道曾让外层命令提前返回 4294967295，但 runner 仍在跑；用 cmd 重定向到 `.tools/*.log` 并等 runner 结束后看结尾 summary，不要重复启动。`--disable-gpu` 可本地复现 CI 的 Edge 软件栅格（`.tools/t12-playwright-ci.config.mjs`，临时）；阴影测试不要依赖单一 GPU 纯色阈值。

## 独立测试与审查（本轮）

- `textui`（task-4）：仅写 TextPanel.tsx 与 editor.css，完成文字属性控件后再由主智能体集成。
- `qa`（task-5、8、10、11、12）：独立写 phase3-text 12 条与 phase3-regressions 7 条，未改 src，只用合成剪贴板；逐条验证坐标、像素、undo/redo、组命令边界。task-12 只读调查 CI 首跑失败：`--disable-gpu` 精确复现 368 并验证 near8 修法，未改 src/tests。
- `review`（task-6、7、9）：只读审查并跑探针。已修复：文字描边/阴影/斜体硬 clip（改 ink 布局、无硬 clip）、组内双击、未启用颜色控件、fontSize 缩放偏移、zoom≠1 阴影与导出不一致（textShadowScale）、组内 inline 后结构命令不整组/孤儿组、LayerPanel canMove 用 raw selectedIds、组内编辑后画布拖动只动一个成员。最后报告无 blocker、无未关闭 major。
- 已接受的 2 个 minor：组内 inline 的 TextPanel 位置/旋转/不透明度是对象级（已加可见提示并写入文档）；拖拽缩放时阴影随临时 CTM 放大、松手按固定 shadow 值重绘而回缩（导出始终用最终参数）。详见 [TESTING](TESTING.md) 与 [DECISIONS](DECISIONS.md)。

## 关键文件与决策

- 模型与合同：`src/model.ts`；文字引擎：`src/text.ts`；共享绘制：`src/render.ts`、`src/export/png.ts`；canvas：`src/canvas/engine.ts`（双击/缩放/组 pointerdown）、`src/canvas/crop.ts`/`privacy.ts` 的 assetId 守卫；state：`src/core/store.ts`、`src/core/selection.ts`、`src/core/keys.ts`、`src/native/clipboard.ts`。
- UI：`src/ui/TextPanel.tsx`、`src/ui/Inspector.tsx`、`src/ui/LayerPanel.tsx`、`src/ui/navigation.tsx`、`src/ui/Field.tsx`、`src/ui/editor.css`。
- 测试：`tests/text.test.ts`、`tests/phase3-text.spec.ts`、`tests/phase3-regressions.spec.ts`。文档：`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/TESTING.md`。
- 关键决策：文本单一整段样式而不是富文本区间；图层框由 ink + textPadding=max(8,fontSize/6) + 描边外扩得出，阴影可溢出且不扩充命中；背景铺满框；阴影 CTM 用 offset 按轴、blur 几何平均补偿；输入会话合并一步；textFocus 是一次性信号；结构命令整组而 TextPanel 几何字段对象级；未启用颜色控件 disabled。

## 已知限制与未验证项

- 未验证：真实中文 IME、其它机器的字体度量、多 DPI 窗口、超长文本性能、旋转+缩放组合、非均匀缩放下样式一致性、真实 Tauri 文本输入/剪贴板；自动化主要是 Windows Edge DPR1（shadow 场景另含 DPR2 探针）。CI 软件栅格归因已用 `--disable-gpu` 本地复现，但未在该 CI 运行中单独打印字体/DPR。
- 文字层框比字形大（含 padding），背景铺满图层框；文字缩略图暂用 Type 图标；阴影不扩充命中范围。已接受缩放结束时阴影瞬时回缩（导出不受影响）。
- Phase 2 的旧 nits 仍在 TESTING：最小图层尺寸、内部剪贴板跨 reset、Field 非法输入、方向键 auto-repeat 历史、inert 后焦点不恢复。当前仍只导出 1× PNG，没有项目保存；不要进入 Phase 4。

## 下一步与验收标准

1. 开工先 `git status -sb`、`git log -5 --oneline`，读 README、docs/PROGRESS.md、ARCHITECTURE.md、ROADMAP.md、PRODUCT §5.8（第 300–323 行）与 TESTING.md。
2. 下一小阶段建议：箭头与基础标注（矩形、圆形、箭头、直线，可评估数字序号）；自由画笔、荧光笔、取色器随后再拆分。按照独立图层对象、可继续修改、公共历史/选择/导出与真实 QA + review 的方式开发，不要改动已验收文字合同去重复造轮子。
3. 验收标准：新功能至少独立 e2e 覆盖真实交互/像素与 undo/redo、类型/lint/Vitest/全量 e2e/build 通过、Tauri 无安装包构建 + Windows 冒烟、更新 TESTING/PROGRESS/本 CHECKPOINT 并按模块提交；随后普通 push main 并跟 GitHub Actions 成功。不要强推、不发布 Release、不要 --all-features。
