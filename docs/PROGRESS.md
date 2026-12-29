## Pixel Studio 2.0 · 阶段 1（2026-12-29）

- [报告 07](../速读报告/2026-12-29-07-全量前两片.md)：1F 已提交 `4202fac`，Edge 最终清单 194 项，前两片通过 37 + 34 项，接第 3 片。

- [报告 06](../速读报告/2026-12-29-06-删除回选与剪切保护.md)：1F 回选和剪切共用事务，静默拒写与重复按键有保护。单测 216、Edge 专项 5、Rust 11、Python 模拟 15、类型、Lint 与前端构建通过。进入全量和最终桌面复验。

- [报告 05](../速读报告/2026-12-29-05-统一绘制专项通过.md)：1E 统一七类绘制，修复重进画笔丢参数和旧框选抢回选择。Edge 定向 31 项，单测 29 项，类型、Lint、前端构建通过。

- [报告 04](../速读报告/2026-12-29-04-绘制联调与删除复现.md)：接手 `ec9ad72`，1E 界面与测试已在工作区，绘制首键改等应用可用。1F 旧核心五项回选失败已核实。

- [报告 03](../速读报告/2026-12-29-03-文字落点与三处打断.md)：1D 修复折叠输入失焦、帮助误建层和旧框选覆盖文字模式。项目 14/14、文字 27/27、单测 205。1E 旧版 0/2，接统一绘制。

- [报告 02](../速读报告/2026-12-29-02-接手补测清单.md)：实际 `1ce600e`，1D 测试另增三条、1E 有两条未跟踪测试。启动项目重开、文字与绘制对照。

- [报告 01](../速读报告/2026-12-29-01-落点联调与草稿隔离.md)：核对 1D 已在工作区，文字专项 5/5，单测 205。首轮 37/38，隔离项目重开时的草稿干扰。

## Pixel Studio 2.0 · 阶段 1（2026-12-28）

- 1D 核心 `addText(point)` 通过单测 202 项。旧版单测 2 项、Edge 5 项均复现；画布与 UI 待联调。[报告 28](../速读报告/2026-12-28-28-文字落点核心.md)。

- 1D 接手 `f9d1114`，旧入口直接建字已核实。先测重复、取消、坐标和折叠输入；1C 不重复验收。[报告 27](../速读报告/2026-12-28-27-文字落点接手.md)。

- 1C `ce120af` 已验收：`EditorShell` 保持图片属性标签，临时工具与折叠恢复，换图/换项目重置；`project.spec.ts` 14/14，Edge 串行拆分 176/176，Vitest 200、Rust 11、类型、Lint、前端/桌面构建和 WebView2 冒烟通过。[报告 26](../速读报告/2026-12-28-26-临时工具标签验收.md)。下一步 1D 文字落点。
- 1B `c5c12d5` 精简入口与图层操作。Edge 定向 14+20、单测 200、类型、Lint、双构建通过。G 实测小窗和键盘删除，另确认 1C 须保持列表挂载。[报告 25](../速读报告/2026-12-28-25-精简入口.md)。
- 1A `f9660a7` 最终 Edge 全量 163 通过，F 复验键鼠通过，G 审查意见已纳入回归。1B 的四个新用例在旧版 2 项失败，见[报告 24](../速读报告/2026-12-28-24-提示验收与入口复现.md)。
- 23:10 `f9660a7` 键鼠竞争、短扫和 Esc 已修，提示专项 5 项及桌面构建通过；全量续跑见[报告 23](../速读报告/2026-12-28-23-键鼠提示与构建.md)。
- 22:55 接手 `f0119cb`，确认提示修改和 3 条测试已在工作区。旧失败证据已核，现定向 3/3，F/G 独立复验中。[报告 22](../速读报告/2026-12-28-22-提示修复续接.md)。

## Pixel Studio 2.0 · 首次接管（2026-12-28）

- 初审完成：[矩阵](UPGRADE_MATRIX.md)、[阶段 1](PHASE1.md)。本轮 Vitest 200、Edge 158、Rust 11、Python 15、类型、Lint、fmt、前端和桌面构建通过。B 与主线复现超限复制后无法保存；C 在 Edge 复现提示遮挡、临时工具丢标签、直接建字。先修 1A 提示遮挡。A/B/C/E 只读分工和中断复跑见 [TESTING](TESTING.md) 与[检查点](CHECKPOINT.md)。
- `main` / `02b43fc`。新[开发方案](../PIXEL_STUDIO_DEVELOPMENT_PLAN.md)优先，历史 Phase 4 保留，原 Phase 5 压测排入新版性能验收。已确认方案原样纳入 Git，PDF 不纳入。开始核对旧实现与测试，见[速读](../QUICK_READ.md)。

## Phase 4 项目与导出已验收（2026-12-28）

应用 `51fec7b`，本机交付副本 `.tools/PixelStudio-Export-51fec7b/pixel-studio.exe`。五个分项均已验收。下一阶段从大图耗时和内存测量开始，见[检查点](CHECKPOINT.md)。以下为倒序记录，旧版待办均已处理。

### 多格式与系统剪贴板（已验收）

- 15:25 `17761aa` 采纳 G 复审建议，驱动用一次 35 秒断言等待可见的复制成功提示，新增 Job 配置、属性设置、创建失败和授权后超时回归。Python 15/15，最终脚本在非交互站再次读回 PNG。G 独立复审另验 7 个模拟场景，无遗留阻塞。F 只用专用临时目录，E 单独写测试，G 只读，主线统一操作 Windows、复验和提交。三人使用默认模型，工具未公开并发上限，最多同时两名。
- 15:22 `61eb8ed` 合入测试进程约束、迟到写入清理和 11 项 Python 回归。`51fec7b` 新副本实际读回 PNG，三处 RGBA 符合预期。第二实例被拒，强退测试驱动后编辑器和 WebView2 退出，互斥锁可用。
- 15:18 `51fec7b` 新副本通过六文件真实落盘、4K、强退恢复及关闭异常验证。F 独立复核 6 组，说明已更新。G 提醒测试宿主异常退出和迟写清理，主线改驱动，E 独立补失败回归。
- 15:16 接手 `da88bcd`，已核对 `51fec7b` 的 Edge 五片全过（清单 158 项），副本与构建哈希一致。主线续验 Windows，F 核对说明，G 只读复核剪贴板脚本。
- 15:11 `51fec7b` 限制预览缓冲异常的影响范围。G 复现并独立复验 11 个状态通过，主线定向 2/2。已构建 Windows 副本，下一步全量与真实桌面复验。
- 15:06 `79443fd` 修复 Esc 和取消后旧提示重新出现。F 独立 8 组，主线修后 Edge 定向 3/3，类型、lint、Vitest 200、Rust 11、前端构建通过。E 加固测试脚本的迟到写入和退出检查。
- 15:01 接手确认 `6fde2fb` 与 `0ef625f` 已完成拖放、跨项目粘贴、半透明序号及质量重试修复。原生剪贴板测试另有两份未提交修改。G、E 复核，F 独立验证，主线负责新一轮全量与开发版交付。
- 14:55 `5256807` 整合失败重试、剪贴板写入超时和小窗口提示修复；`267a58d` 已在非交互站读回 Windows PNG，旧桌面程序检查通过。类型、lint、198 项单测、11 项 Rust 和 Edge 专项 10 项通过。G 发现三处边界问题，下一步见[检查点](CHECKPOINT.md)。
- 14:52 从 `1d777f9` 接手更新中的重试和剪贴板脚本。已核实旧 Edge 三片通过。只读探针复现跨进程桌面查询拒绝访问，并在专用桌面上直接枚举到编辑器与浏览器窗口。新一轮 F/G 独立验证中。
- 14:46 Edge 分三片完成 145 项，原生 6 文件像素、4K 和强退恢复通过。独立 F 复验 JPEG/WebP 质量 1、99、100，8K 实际解码及上下文故障后重试。剪贴板脚本因未确认 WebView2 桌面而主动终止，尚无 Windows 读回结论。
- 14:41 从 `0ca8b69` 续接。上轮 Edge 无结果文件，桌面已有 exe；本轮把全量与原生保存结果留在 `.tools/phase4-*.log`，方便中断后按项接手。F 独立测质量两端与大尺寸，G 独立复核导出；两者均用默认模型、各自临时目录。工具可用 general 与 explore，未公开并发上限，本轮并行两名 general。
- 主线 `6f12398` → 原生 `654846e` → 功能 `138ec6a`。按文件隔离，C 负责界面，E 负责 Rust 原生保存，F 负责编码像素测试，G 独立审查。主线负责导出合同、离屏合成、系统图片写入、桌面冒烟和整合。类型、lint、Vitest 197、Rust 11、前端构建、Edge 定向 8 项已通过；全量和桌面验收见[检查点](CHECKPOINT.md)。

### 倍率和自定义尺寸 PNG（已验收）

- 文件菜单可用四档倍率或精确宽高，旧 1× 保留。通过实际导出像素、极限输入拦截、相同画板不同视口及 Windows 保存载荷验证。最终全量 Edge 126/126，详见 [测试](TESTING.md)。


### 指定区域和选中对象 PNG（已验收）

- 接手时 `main` 已到 `04abfab`。整合 `feature/png-area` 的未提交选择范围、界面、测试辅助及原生保存改动，原工作树保留。原生替换 `2b61e5d`、范围 `a34f1dd`、桌面脚本 `739c86b`。类型、lint、Vitest 192、Edge 137、Rust 8、构建及 Windows 保存对话框写入和解码通过。原 1× 快捷入口保留。
- 按文件隔离：F 独立新增 6 条下载像素回归；G 独立复现奇数留边串色、组内文字带出其他成员、直线命中框误入范围，主线修复并加测，G 复验通过；E 提供仅控制测试进程的 Win32 保存脚本，主线执行。工具未提供并发上限查询，本轮最多同时 3 名子智能体，均使用默认模型。下一项为 JPEG、WebP 及剪贴板。

### 自动保存与异常恢复（已验收）

- 续接加固：Worker 无响应 60 秒后终止，下一次可重试；退出确认期间发生新编辑则取消本次关闭。隔离 WebView2 强退恢复、取消及失败后继续编辑通过。

- Worker 打包、IndexedDB 严格事务、Web Lock 所有权及连接/事务超时。异常重启可恢复编辑、撤销和导出像素。恢复不沿用原文件授权，浏览器下载不清草稿。详见 [验收](TESTING.md)。

### 项目保存与打开（已验收）

- 项目保存、另存为和打开支持自包含 `.pixproj`。包内使用版本化 JSON 及按内容去重的已引用原图。全部素材校验、解码通过后替换文档。保存点参与脏状态判断，重开后建立新历史。Windows 采用同目录临时文件换入。

## Phase 3 功能完成（2026-12-28）

Phase 3 已实现单图打码、文字图层、四种基础标注、自由画笔、荧光笔、数字序号标记、取色器及亮度、对比度和饱和度。图片调整已覆盖曝光、色温和黑白。锐化和整图模糊已接入。图片装饰已接入。自动拼图支持横向、纵向、网格和九宫格。下一阶段进入项目与导出。当前仍只导出 1× PNG，项目保存属 Phase 4。接手先读 [最新检查点](CHECKPOINT.md)。

### 自动拼图（2026-12-28）

- 多选符合条件的图片后可按固定顺序或网格自动排版，设置间距、留白和尺寸。可选适配画板和继承装饰。应用一次历史，图层保留原素材、旋转、裁剪及可编辑性。

### 图片装饰（2026-12-28）

- 图片独立支持圆角、描边、外边距、纯色和渐变背景、阴影。数值可预览和一次撤销，重置保留原有调整。PNG 和取色复用画布绘制。

### 图片调整第三批（2026-12-28）

- 锐化和整图模糊支持滑块、精确输入、撤销及全量重置。效果以原图分辨率处理，共用于画布、取色和 PNG。空间滤镜在采样前先清除纯色遮挡下的内容。

### 图片调整第二批（2026-12-27）

- 曝光、色温和黑白复用单图属性、历史和重置。关闭黑白恢复当前彩色效果。调整结果进入预览、取色和 PNG，打码依旧在调色之后绘制。

### 图片调整第一批（2026-12-27）

- 亮度、对比度和饱和度支持整数输入、拖动预览、取消和一次重置。原图保持不变，同源副本独立调整。预览、取色和 PNG 使用同一条先调色再打码的路径。
- 独立审查发现拖动中按 Tab 或窗口失焦会拆分历史。现已修复并新增两项 Edge 回归。Windows 4K 冒烟脚本增加实际画布像素和撤销检查。代码及测试截至 2f8dcae，详见 [测试](TESTING.md)。

### 画板取色器（2026-12-25 深夜）

按 I 查看合成颜色和 Alpha，点击固定，支持选中层改色、闭合标注填充、下一笔默认颜色。主智能体负责合同、共享绘制、采样与状态，整合后实测 150% 缩放下的坐标与 256 级透明度。受含主智能体共 4 个并发槽位限制，本轮分批调用 4 名子智能体。

- pickcanvas 和 pickui 分别使用独立 worktree 实现画布交互与取色面板。pickcanvas 提醒分数 DPR 取整风险，主智能体在 921×621 窗口复现偏一像素，改用 CSS 视口逆变换并补测。
- pickqa 在共享目录独立编写 6 项 Edge 用例。pickreview 只读审查发现隐藏选框时 Delete 仍能删除目标层，主智能体拦截取色状态下的删除和方向键并补测。验收记录见 [TESTING](TESTING.md)。

### 数字序号标记（2026-12-25 晚）

按 N 连续放置、拖动预览、逐个撤销，V 退出。独立图层支持编号、直径、底色、位置、旋转角度和透明度编辑，黑白字色自动选择。可组合、复制、隐藏和锁定。完整规则见 [README](../README.md)。

主智能体负责数据合同、状态、快捷键、渲染、审阅、集成和回归。并发上限含主智能体共 4 个，分批调用 4 名子智能体。badgecanvas 和 badgeui 在独立 worktree 交付画布交互和界面，badgeqa 在共享目录独立编写 5 项 Edge 测试，badgereview 只读复现副本改号后名称滞后及组缩放触底时锚点漂移。主智能体修复后增加编号断言、组缩放和半透明合成回归，详见 [TESTING](TESTING.md)。

### 自由画笔与荧光笔（2026-12-25 傍晚）

新增 B 自由画笔和 J 荧光笔，支持单击、连续绘制、预览、取消与每笔独立编辑。默认荧光笔 40% 不透明度，同笔交叉处只合成一次。改变笔宽时保持中心线不动。

本轮按主智能体加 3 名子智能体并发上限分批调度。inkcanvas 和 inkui 在独立 worktree 实现采样与画布交互、侧栏与标注面板。inkqa 在主线独立编写 5 条 Edge 测试。inkreview 只读复现粗笔迹极限缩小时固定端偏移约 10 px。主智能体负责公共模型、历史、快捷键、渲染与集成，在缩放事件中按对侧锚点限制最小尺寸，并添加 PNG 像素和撤销回归。验收记录见 [TESTING](TESTING.md)。

### 基础标注（2026-12-25 下午）

按 A 进入一次性绘制，支持箭头、直线、矩形和椭圆。图层可单独编辑、移动、旋转、组合、锁定、复制和撤销。Shift 限制角度或长宽比。标注用项目像素定位，预览与 PNG 复用绘制函数。

本轮最多同时运行主智能体和 3 名子智能体，分批使用 4 名子智能体。markcanvas 与 markui 分别在独立 worktree 交付画布手势和属性面板。markqa 在共享目录独立编写 5 条 Edge 测试。markreview 只读复现编号重复和箭头角点变形后端点偏移。主智能体维护模型、状态、绘制、导出，审阅合入后修复上述问题并补测端点与历史。测试环境热更新问题见 [TESTING](TESTING.md)。

### 可编辑文字图层（上一小阶段）

按 PRODUCT §5.8 文字项完成：文字内容、字体/字号/颜色、粗斜下划线、左中右对齐、行间距、背景、描边与阴影。入口为 Rail / 图层面板的「添加文字」或 T；双击画布文字可再次编辑。文字层沿用普通图层的移动、缩放、复制、排序、锁定、显隐、组合与历史，不参与裁剪和打码。

- 合同与共享绘制：`src/text.ts` 的 `normalizeText` 自愈并限制字号 6..600、lineHeight 0.6..4、strokeWidth 0..40、shadowBlur 0..100、offset ±100、颜色 #rrggbb；`textLayout` 用 Canvas TextMetrics 的实际 ink 边界 + `textPadding=max(8,fontSize/6)` + 描边外扩得出图层框；`drawTextBody` 同时供 Fabric 预览与 1× PNG 导出。旧矩形硬 clip 已移除，阴影可超出图层框。
- 状态与历史：`textFocus` 为带 seq 的一次性聚焦信号；textarea 聚焦→input×N→blur 合并为一步撤销，快照只在 tab 私有 `textSession`；样式改动经 `setText` 先行 settle 并独立一步。默认文字 48 px 微软雅黑居中，添加即选中；空文字保留最小 32×16 图层框，锁定/隐藏/空 textFocus 不加入空历史。
- 阴影缩放：Canvas2D shadow 不随 CTM 缩放，`textShadowScale(ctx)` 取变换两轴对 offset 按轴、blur 按 sqrt(x*y) 几何平均补偿，fit≈47.1%/75%/100% 下预览与导出映射误差 ≤3 px。非均匀 CTM 的 blur 只是近似。
- 组内编辑与整组命令：组内双击用 `searchPossibleTargets` 找实际文本层，`requestTextEdit` 临时把 selection 缩为单成员但保留 groupId；`src/core/selection.ts::expandGroupSelection` 供方向键、复制/剪切、删除、复制、排序、对齐、解组与 LayerPanel 上下移/拖拽排除使用。canvas pointerdown 若组未整组选中会先恢复整组再开始变换；ungroup 允许清掉单成员残留组。TextPanel 顶部提示：位置/旋转/不透明度是对象级，其他结构命令整组。
- 缩放与颜色：object:modified 按偏离 1 更大的 scale 轴换算 fontSize，经 normalizeText + textLayout 重建宽高，与 x/y/rotation 一次 patch；未启用的背景/描边/阴影颜色控件 disabled；锁定只显示提示。
- 入口：Rail 的「添加文字 (T)」、LayerPanel 的「添加文字图层」和 T 走 store.addText；文字层显示 Type 图标（aria-label 文字图层），不生成内容缩略图。文字属性 25 个 aria-label 唯一，canvas 文字无图片素材依赖，素材回收不处理它们。
- 验收（2026-12-25）：`pnpm typecheck`、`pnpm lint`、`pnpm build` 通过；Vitest 50/50（9 文件，新增 text 9 条）；Playwright 49/49（1 worker，1.3 m；新增 `phase3-text.spec.ts` 12 条与 `phase3-regressions.spec.ts` 7 条）；`cargo test --locked` 1/1；`pnpm tauri build --no-bundle` 成功，EXE 22,895,266 字节 / 11:00:31 / SHA-256 `1404A3EC…C02313`，WebView2Loader.dll SHA-256 `86545B66…96D5`；已同步 `.tools/PixelStudio-Windows`；`node scripts/smoke-windows.mjs` 输出 WebView2 载入并切换 3840×2160；GitHub Actions：[run 51716560083](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51716560083)（head 1289c31）全部步骤 success（含 49 条 e2e、Windows 构建与 WebView2 启动；job 完成于 03:31:03Z）。完整数字见 [TESTING](TESTING.md)。
- CI 首次失败与修复（2026-12-25）：[run 51713793436](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51713793436)（b9972b8）49 条 e2e 48 passed / 1 failed，唯一失败为 100% parity 用例的阴影纯紫像素阈值（实测 368 < 500）。QA 用 `--disable-gpu` 精确复现，确认是 Edge 软件栅格通道量化，不是阴影丢失；测试（提交 1289c31）改为 near8 阴影计数 + 无阴影基线 + 质心右下/右边界扩展，不放宽 parity。`--disable-gpu` phase3-text 12/12、GPU 12/12、全量 49/49 后 CI 重跑通过。

### 本轮真实子智能体分工

- `textui`（task-4）：仅写 `src/ui/TextPanel.tsx` 和 `src/ui/editor.css`，交付文字面板全部控件、textarea 历史接线、disabled 状态与可达标签，并自测。
- `qa`（task-5、8、10、11、12）：只写 `tests/phase3-text.spec.ts` 12 条与 `tests/phase3-regressions.spec.ts` 7 条（独立像素/坐标/undo 断言），先后为阴影缩放/组内结构命令/组内拖拽恢复/上下移边界补回归；使用合成剪贴板，未改 src。task-12 只读调查 CI 首跑失败：`--disable-gpu` 精确复现 368 并双后端验证 near8 修法，未改 src/tests。
- `review`（task-6、7、9）：只读审查与 .tools 探针。首轮发现 major 硬 clip 与 3 minor（组内双击、颜色静默启用、fontSize 缩放偏移）；复验后又发现 major 阴影不随 zoom、minor 组内结构命令半组/孤儿组与 LayerPanel canMove。主智能体逐项修复，task-9 独立复验通过；最后保留两项已接受 minor（对象级 TextPanel 字段已提示；缩放瞬时阴影回缩已在文档说明）。
- 主智能体：合同、store/canvas/render 集成、全部缺陷修复、CI 阈值测试修复、49 条 e2e/构建/冒烟/文档/提交与 CI。有限制：可选模型只有 deepseek-flash；worktree 未使用，本轮按文件归属与顺序实现、QA 专属测试文件、review 只读。

### 已知限制（文字小阶段）

- 已接受：拖拽缩放时阴影随临时 CTM 放大，松手 font size 锁定后按固定 shadow 值重绘而略回缩；导出使用最终参数。缩放不联动 shadow/stroke；非均匀 CTM blur 为几何平均近似。
- 图层框含 textPadding 与描边外扩；大字号文字层框大于字形，背景铺满框，阴影可溢出且不扩充命中范围；文字缩略图暂用 Type 图标。
- 未验证：真实中文 IME、其它系统字体度量/多 DPI、超长文本性能、旋转+缩放组合、非均匀缩放下的样式一致性、真实 Tauri 文本输入/剪贴板；自动化以 Windows Edge 为主。

### 单图打码（2026-12-25，上一小阶段）

在 Phase 2 验收提交 9960989 上完成 PRODUCT §5.6 单图打码，支持矩形/自由笔、纯色/马赛克/模糊、区域参数修改与删除；原图归一化坐标随图层变换，裁剪预览与导出复用处理结果，缩略图改用盾牌。操作见 [README](../README.md)，验证见 [TESTING](TESTING.md)。打码子阶段上限含主智能体共 4 个并发，使用 regions、privacyui、privacyqa、phase3review 等真实子智能体；review 发现透明图轮廓残留，主智能体修复合成与边缘衰减并补回归。多张大图缓存预算性能尚未压测。

## Phase 2 验收记录（2026-12-24）

Phase 2 在 Phase 1 的无限画板与图层基础上补齐核心编辑：非破坏性裁剪（固定比例、旋转/翻转后的指针裁剪、恢复原图框）、10 种形状蒙版与内部缩放/旋转/偏移（Ctrl+Alt 内移）、多选与分组/解组、组锁定与显隐、对齐与等间距、拖拽排序、智能吸附（Alt 临时绕过）、内部与外部图片剪贴板。导出仍为 1× 透明画板 PNG；尚未实现可编辑项目存储、高分辨率导出或 Phase 3 标注美化。

### 三项 e2e 的修复
- 根因：`src/main.tsx` 的 `actions.busy` 是 React 渲染时的旧闭包值。导入任务结束、`.operation` 已移除但 effect 尚未重绑时，快捷键处理仍读到 `busy=true`，吞掉 `1`，后续像素断言按 47.1% 适应缩放计算。修复为 `busyRef` 实时 getter；`running` 仍防止并发长任务。
- `tests/phase2.spec.ts` 在导入后等待 `.operation` 消失，通过“实际像素 (1)”按钮及 `缩放比例=100%` 断言进入 100% 再执行像素断言；新增“在 `.operation` 移除的同一次 MutationObserver 回调里同步派发 keydown”的回归，修复前必红、修复后必绿。QA 用修复前副本实测得到 47.1%。
- 复验：`pnpm typecheck`、`pnpm lint` 通过；Vitest 35/35（6 文件）；Playwright 24/24（31.6 s，1 worker；`phase2.spec.ts` 9/9）；`cargo test --locked` 1/1；`pnpm build` 通过（主 JS 716.32 kB，gzip 227.71 kB；CSS 19.12 kB，gzip 5.38 kB；仍有 >500 kB 提示）；`pnpm tauri build --no-bundle` 生成 22,885,663 字节 EXE（SHA-256 `AA88A3C5…`；含 portal busy 修复的最终源码）；`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过（WebView2 载入编辑器并切换到 3840×2160）。
- Windows 交付副本 `.tools/PixelStudio-Windows` 已同步新 EXE 与 WebView2Loader.dll。完整命令、计数与哈希见 [TESTING.md](TESTING.md)。
- GitHub Actions：[Windows verification 51608340977](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51608340977) 在 af380dd 全部成功（2026-12-24，约 9 分 42 秒）：typecheck、lint、Vitest、Rust tests、Windows 构建、锁文件检查、Edge e2e、ci-smoke WebView2 4K 切换全部通过。

### 独立测试与代码审查（真实子智能体）
- `qa`（task-1）：在只读需求与接口约定下独立编写 `tests/phase2-independent.spec.ts` 9 条端到端：旋转 4:3 裁剪、缩放后的指针裁剪、菱形蒙版、椭圆 Ctrl+Alt 内移与移除、组/解组与锁定、混合显隐与隐藏层、吸附/Alt/排序撤销、内部及合成 DataTransfer 外部剪贴板、导入后 keyboard-1 竞态。QA 还指出原始“直接按 1”的回归在修复前也会通过，并改为同步 MutationObserver 场景；单独验证了像素、alpha 包围盒与 undo/redo。该文件只使用合成 ClipboardEvent/DataTransfer，不触碰本机用户剪贴板。
- `review`（task-2）：独立通读 Phase 2 diff 与坐标/裁剪/蒙版/历史/UI 代码并运行 Playwright 探针。结论：无 blocker、无 major。2 个已复现 minor：F1，Ctrl+Alt 内移监听在合法性检查前吞掉 Ctrl 多选点击（`src/canvas/innerMove.ts`）；F2，文件任务 busy 期间编辑入口仍可撤销/编辑，导出会读撤销后的状态（`src/ui/navigation.tsx`、`src/ui/Inspector.tsx`）。两者已修复并各加一条 e2e 回归。
- `review`（task-3 复验）：F1 已关闭（修复前副本 `toHaveCount(0)` 实测 1）；F2 的 EditorShell inert 路径生效，但发现 Radix 编辑菜单 portal 挂到 body、不在 inert 子树内，busy 时仍可点“撤销”使 layers 1→0。主智能体给四个编辑菜单项与帮助项加 busy 禁用，并加 portal+drop e2e（修复前会失败）。review 还更正保真度：`.operation` 全屏遮罩和键盘门控在修复前已拦住真实指针/键盘，原 in-flight 测试的唯一失败点是 `inert` 属性断言；inert 仍对辅助技术/程序化路径有意义，故保留属性守卫并另覆盖 portal。
- 已接受的 nit 与未验证边界见本页“已知限制与下一步”及 TESTING“待手工复核与已知限制”。F7 过期文档数字已在本轮更新。

### 已知限制与下一步（Phase 2 边界）
- 指针拖拽缩放可把图层压到极小（实测 0.024×0.012），没有最小可交互尺寸；属性输入仍拒绝 `<=0` 的宽高。重新拉起可撤销。
- 内部剪贴板快照只有下一次 copy/cut 才替换；新建/重置项目不会清空它，故旧图层仍可粘贴到新项目（素材由 collect 保留并回收，不是内存泄漏）。
- 属性 Field 的非法输入会静默恢复原值；方向键长按 auto-repeat 每个 keydown 都提交一步历史，可能快速填满 80 步。均不影响数据正确性。
- busy 的 inert 切换会把先前聚焦的按钮变为 body 焦点，任务结束后没有恢复；只影响辅助技术/焦点路径，未在真实 Tauri 读屏场景验证。
- 未实测：真实 Tauri 剪贴板与文件对话框、资源管理器真实拖放、跨屏 DPI、8K/1.28 亿像素压力、组旋转/缩放极端组合、旋转后的吸附、非连续多选排序及 Chromium/Edge 之外的浏览器。原生冒烟只验证 WebView2 载入与 4K 切换。
- 按 [ROADMAP.md](ROADMAP.md)，项目保存/恢复、高分辨率与多格式导出在 Phase 4，标注美化是 Phase 3；本轮未进入 Phase 3。多智能体本轮实际使用 `qa` 与 `review` 两名子智能体（运行上限 8，按共享任务板认领 task-1/2/3），主智能体负责接口、修复、整合、构建与发布；旧分支 p2canvas/p2ui/p2native 已在前一轮合入。

---

# Phase 1 历史交付记录（0.1.0）

Phase 0 完成。Phase 1 功能已集成，主要验收通过，原生手工复核项见 [TESTING](TESTING.md)。启动与本机构建位置见 [README](../README.md)。初始 D:\PixelStudio 为空，无 Git 历史或 GitHub URL。现已将 origin 指向 [chenxi0659/Pixel-Studio](https://github.com/chenxi0659/Pixel-Studio)，主分支为 main，按模块提交。未发布 GitHub Release。

## 实现范围

- 简体中文桌面布局、系统标题栏、菜单、帮助、深浅与系统主题、可折叠和拖宽面板、状态栏。无图时显示导入入口。
- 透明画板与无限工作区分离，预设和自定义尺寸，滚轮锚点、空格/手形平移、适应与原比例。导入 PNG/JPEG/WebP/BMP、批量选择和拖放，非破坏性移动、缩放、旋转、位置与宽高精确输入、不透明度、缩略图、选择同步、显隐、复制、删除和上下移。
- 80 步历史，原图复用，1× 离屏 PNG，桌面原生保存对话框与退出确认。尺寸单边 1–8192 整数、面积最多 33554432 像素。原文件单张 64 MiB、单批 256 MiB，单素材 4800 万像素、含历史去重后共 1.28 亿像素。
- pnpm 冻结安装、严格类型检查、ESLint、前端构建、Windows GNU 调试及优化构建通过。Vitest 16、Playwright 6、Rust 1 项全过。实机验证 Windows 选择文件、导出和重新解码 4K PNG。

## 多智能体交付

运行环境上限为主智能体加三名并发子智能体。分批实际调用五名子智能体，沿用父模型，未单独改模型或推理强度。开发任务使用 .tools 下的三个独立 Git worktree，各分支经检查差异、模块测试后合入。集成测试仅写指定测试文件，审查员只读。

|负责人|交付与问题处理|
|---|---|
|主智能体 A、D 与集成|src/model.ts、core、assets、export、main.tsx、配置和文档。处理奇偶尺寸半像素混色、预解码内存检查、跨尺寸撤销适应、集成退出保护、测试模块热更新重复实例。执行发布版与便携副本验证|
|canvas / B|graphics 分支，src/canvas。Fabric 交互、矩阵、坐标测试，修复 Esc 使临时位置与导出失配问题|
|ui / C|interface 分支，src/ui。编辑器、主题、属性与图层，统一原生标志、存储不可用时降级|
|native / E|desktop 分支，src/native、src-tauri。项目本地 GNU 工具链、原生模块、关闭保护、测试。收窄拖入文件夹授权，移除前端通用写权限|
|qa / F|tests/editor.spec.ts 初始两条独立 UI 路径，验证控件、真实下载、历史、平移和拖放。主智能体追加三条回归|
|review / G|独立复现 Esc 和奇数尺寸原色丢失，发现撤销跨尺寸视口与关闭确认风险。前两项已有端到端回归，后两项有单元验证|

## 已知限制与下一步

尚无可编辑项目存储、恢复、裁剪、蒙版、分组、多选、剪贴板、滤镜、标注和多格式导出。当前载入静态图片，未专门处理动画帧。大批量素材与历史同时驻留会占用内存。前端主块超过 Vite 默认警告值。未实测其他操作系统、资源管理器真实拖放、跨屏切换和长期内存压力。原生关闭确认实际按钮仍需手工复核。

首次构建时本机缺少系统 Rust 和 MSVC，使用 .tools 下便携 Rust、系统 MinGW 与 WebView2。临时下载副本保留在 Git 忽略目录。未生成安装包。下一阶段按 [路线](ROADMAP.md) 先补原生回归，再开发裁剪与蒙版的局部坐标和像素测试。

## Windows 双工具链验证

[GitHub Actions 51598969892](https://github.com/chenxi0659/Pixel-Studio/actions/runs/51598969892) 在 f85c1b9 完成。Windows x64 MSVC、Rust 1.100.1、Node 24。类型、Lint、Vitest 16、Rust 1、Edge 6、发布版构建、锁文件检查及 ci-smoke 专用版 WebView2 4K 切换全部通过。前两轮远程调试端口连接超时，改用条件编译的页面检查。测试进程退出时有 Chromium 窗口类注销 1412 日志，成功结果已在退出前读回。远程不发布产物，测试版会覆盖运行器上的普通 EXE，正式发布禁止启用 ci-smoke 或 --all-features。

本机已使用新装的系统 Rust 1.100.1 GNU 和 MinGW 通过 cargo test --locked、Tauri 发布构建和普通 EXE 的 WebView2 4K 检查。无需加载便携环境。QA 子智能体检查测试可移植性，review 子智能体复核配置与测试入口隔离，主智能体实现工作流并负责运行、排错和验收。
