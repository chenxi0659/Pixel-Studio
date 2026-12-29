# Pixel Studio 2.0 检查点 · 2026-12-29 · 2G/2H Edge 全量 284/284

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 61](../速读报告/2026-12-29-61-右键与样式全量通过.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 现场

- `main@66947be`，应用 `169d923`，领先 29，未推送，仅提交记录。39 文件 284/284 已核实，见 TESTING 和报告 61。接 Tauri 构建、隔离 WebView2 和使用说明，不重复浏览器复核。

- `main@d84b866`，应用 `169d923`，领先 28，未推送，本批仅文档。新增 72 项完整结果，累计 219/284，接交接单 D 的 `picker` 起 12 文件与桌面。源码、测试与构建配置相对 `169d923` 无差异。

- `main@169d923`，领先 27，代码干净，当前仅文档随检查点提交，未推送。8 份完整结果 147/284，`2a` 选择器超时已拆跑补齐，额外复验 3/3。接 HANDOFF D 所列 20 文件和 Windows。

- `main@ca4918c` 领先 26，八份源码和一份测试随本次记录提交，未推送。报告 57 的七项均已修复并复验。F/C 独测样式及菜单 17/17、内存 256/256，G/B 只读结论已处理。主线类型、Lint、十文件格式、单测 399、前端构建通过。Edge 清单 284，`4a`、`3ctx`、`3style` 通过 63 项，接交接单 D 的 34 文件和 Windows。无须再做修前检查。以下均为历史。

- `main@598b7cf`，领先 25，未推送。本次随记录提交两个 spec 的失败用例。独立审查结论均已由主线在 Edge 复现，见报告 57 和 TESTING；修复前不得按原清单验收。F/C 补充独测在途。直接按交接单 D 修复，不重复跑修前。

- `main@91699ac` 接手领先 24、未推送。工作区 `canvas/engine.ts`、新增 `canvas/WorkspaceCanvas.ts`、`core/layerContext.ts`、`ui/LayerMenu.tsx`、`ui/StylePicker.tsx` 和 `tests/layer-context.spec.ts` 随检查点提交。已核对旧失败记录，专项 8/8，类型、Lint、格式通过。Windows，Node 24.18、pnpm.cmd、Cargo，general/explore、Pirten 两个聊天模型，无公开并发上限。本轮两名默认 general 在共享目录只读复核 G/B 画布、F/C 菜单与独立测试，主线独占写入、Edge、桌面和 Git。接复核反馈、Edge 全量 39 文件 279 项、单测与桌面、说明。以下为历史。

- G 补充风险：菜单按住右键从复制样式划到删除后释放；画布拖 A 时副指针右键释放、或左右键交叠先松左、或取消后无键移动再点 B。需优先验证是否误删或带入旧变换，暂不交付桌面版。

- `main@cbad4ed`，领先 23，未推送。F 旧笔迹、扩展字段和单成员组已用单测复现并修；主线补小窗提示和 `trackContextPointers` 跨入口防换选，随检查点提交。专项 36/36、Edge 3/3，类型、Lint、Rust 11 和 Python 模拟 15 通过。G 反馈对齐子菜单和样式对话框取消后失焦，接 Edge 回归及同入口副指针，再跑全量和桌面。

- 续接 `main@3274b8e`，领先 22，未推送。交接所列 7 文件已扩展至 23，含两个菜单入口、组内属性保护、`styleChanges` 和桌面测试，随本次检查点提交。`pnpm.cmd typecheck`、Lint、脚本语法、单测 32/32、Edge 专项 18/18 通过。Windows、Node 24.18、pnpm.cmd、Cargo、general/explore、Pirten 两个聊天模型，无公开并发上限；本轮两名默认 general 在共享目录独立复核，F 测试仅可新增 `tests/layer-commands.test.ts`，G 只读审查。主线独占其他文件、Edge、Windows 和 Git。接复核修复、全量、桌面；2F 以下均为历史。

- 接手 `main@7552092` 领先 21，未推送。工作区 6 改 1 新详见交接单，已有 `editGroupMember`、`contextActions` 和 `canvasContextTargets`，尚无菜单及样式入口，未测试。Windows、Node 24.18、pnpm.cmd、Cargo、general/explore，两个 Pirten 聊天模型，无公开并发上限。四名默认 general 只读分析 A 样式、B 画布、C 用例、E 桌面，再按专属文件隔离；主线独占接口、共用菜单、Edge、桌面执行、文档和 Git。下一步覆盖 §6.3/6.4 两入口、七类字段、锁定、历史、输入与打码，再做独立复核、全量和桌面。以下均为历史。

- `main@fd3eb16` 干净，领先 20，未推送；应用 `922390b`，桌面脚本 `bfca354`，更新本次文档。折叠修后 13 批全量 Edge 252/252、单测 382、类型、Lint、前端、Rust fmt 和 11 项、Python 模拟 15 项、Tauri 和隔离 WebView2 均过。下一步 §6.3/6.4 画布列表共用菜单、组内属性、极端顺序与样式白名单；旧进度见下。

- `main@922390b` 代码已提交、未推送，当前仅同步文档。Edge 修后 210/252，余下七份见交接单。编译和桌面仍待跑。

- `main@bfca354` 后修复 `LayerPanel`、`useLayerFolds` 和两份 Edge 测试，随本检查点提交，未推送。F/G 本轮已结束，见 TESTING。类型、Lint 已过，修后全量 84/252，接 `layer-budget` 起 23 文件，再跑单测、构建及隔离桌面。

- 最新：实际 `main@0430c38`，接手领先 17，未推送。三份工作区补测已核对，随本次文档提交；没有未跟踪文件。Windows、pnpm.cmd、Cargo、general/explore、两个 Pirten 聊天模型，无公开并发上限。上轮 F/G 结论未写入仓库，已安排两名默认 general 在同一工作区只读复验（F 内存与边界，G UI 和交互），主线独占写入与 Edge。`.tools/2f-extra` 3/3，全量 43/249，接 `editor` 起 29 文件和 Windows。以下为历史。

- `main@89600b6` 进入 2F，未推送。两名默认 general 先分析，按新增文件隔离：A `src/ui/layerTree.ts` 和 `tests/layer-tree.test.ts`，C `tests/layer-tree.spec.ts`。主线审阅、集成 `LayerPanel`、`LayerBranch`、`useLayerFolds`、`EditorShell` 和 `Inspector`，维护公共 `Editor.documentEpoch`，另写迁移和绘制用例。一起提交本批改动。独立 F（内存验证）、G（只读审查）在途。
- 主线已验 2F Edge 8/8、类型、Lint 和单测 382/382。只在文档替换时重置 UI；折叠不改图层或历史，交错组按段共享状态，分开组 ID 和来源 ID。接窄栏、组内文字、F/G 反馈、全量与桌面。以下为已完成的 2E 基线。

- `main@32634f0` 续接时干净，领先 14，未推送。`git diff --name-status 312e95b..HEAD` 仅文档。应用 `312e95b`、桌面脚本 `9809940` 已验收并提交，当前同步文档。Windows、Node 24.18、`pnpm.cmd`、general/explore、Pirten 两个聊天模型，无公开并发上限。两名默认 general 共享目录只读分析下一项树结构（A/E 核心与存档、B/C 面板与交互），主线独占应用、桌面、Edge、文档和 Git。

- 2D `58091e8`；2E `acbfbe0` 核心存档、`960d8b7` 剪贴板、`9ddaee1` 画布与输出、`312e95b` UI 和浏览器桌面用例。`core/references.ts` 以 `redaction:来源ID:局部ID` 解析独立子层，选择不扩组，仅带 `redactionLayers:1` 的 V2 启用 `layerState`。原 PDF 和两份 pyc 已跟踪，不要改动；保留旧工作树和 `.tools/PixelStudio-Export-51fec7b`。

## 验收与下一步

- 已修报告 40 的笔迹跳角，F 验出 `id/assetId` 和组内回贴失效，运行时拒绝改身份，剪贴板改用短期订阅。G 的顶栏导出、指针丢失、焦点已修：`redactionGesture` 临时门控、按指针取消、先提交字段再命中，重叠时优先当前子层。单测 376/376、Edge 专项 11/11、类型、Lint、前端、Rust 11 和 Python 模拟 15 通过，见 [TESTING](TESTING.md)。
- `312e95b` 全量 36 文件 239/239，`.tools/2e-final-` 后缀 `1a/1b/2/3a/3c/3d/4a/4b/5r1/5r2/5p/5new/5old/6ui/6files/6tabs` 共 16 份完整结果。Windows `--no-bundle`、脚本语法、隔离 WebView2 通过，4 张 4K PNG 逐次检查 2 点，隐藏时无保存请求。下一步 §6.1 以现有层序和关系生成可折叠列表，先测非连续组合、选中打码、同 ID 重开和拖排，验收后再做右键、样式。
- 旧程序无法读 V2。项目、草稿含原图。保留离线优先；系统原生对话框落盘、真实剪切、物理触控、完整中文 IME、多屏 DPI、压力、安装卸载、签名和远端 CI 不在已有结果内。
