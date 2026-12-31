# Pixel Studio 2.0 需求完成度矩阵

2026-12-28 首次审查，需求基线为[任务书 v1.0](../PIXEL_STUDIO_DEVELOPMENT_PLAN.md)。2026-12-30 更新至 `main` 应用及测试基线 `8fe79d1`，程序版本仍为 0.1.0。阶段 1、2A–2H、Windows §12.2、§12.3、3A–G、4A–C 和 5 已验收。832 项单测、404 项 Edge、双构建与 Windows 离线素材重启专项通过。详见 [TESTING](TESTING.md)。

**读法**：已实现＝该行限定范围有实现与验证；部分实现＝存在可用子集；未实现＝缺目标行为，即便已有相似能力；风险＝已有冲突、复现故障或缺关键可靠性证据。状态按能力分开，不将阶段数量折算为产品完成百分比。证据中的 `.spec.ts` 位于 `tests/`，`.test.ts` 为 Vitest；代码核对、独立探针和正式回归分别标注。后续阶段列为排期建议。

## §1–2 产品和工程基线

|需求|状态|证据、差距与处理|
|---|---|---|
|§1 快速组合和自由编辑共用项目；单图无损编辑|已实现|`core/collage.ts` 和 `store.applyCollage` 在同一 `Project` 内排版；裁剪、翻转、蒙版、调色不改原文件。`collage.spec.ts`、`phase2-independent.spec.ts`、`project.spec.ts`。保留。|
|§1 桌面效率、完整图层、批处理、高分辨率|部分实现|深色中文工作区、快捷键、批量导入、群组操作、离屏导出可用；新对象、快捷创作、批量输出和压力指标按下表分期验收。|
|§2 项目审查|已实现|计划所列 8 个路径均存在；代码、依赖与存储限制见[架构与冲突](#架构与冲突)，首次复跑见 [TESTING](TESTING.md)。`QUICK_READ.md` 接手时缺失，已补。|

### §3 界面与工具 · 阶段 1

|需求|状态|证据与下一步|
|---|---|---|
|3.1 选择、平移、裁剪、图片打码、标注、文字、取色|已实现|`ui/navigation.tsx::Rail`、`core/keys.ts`、`canvas/engine.ts`；文字已按点击落点创建，打码只作用于图片。`editor`、`phase2`、`picker`、`text-placement` 等用例。|
|3.1 箭头、直线、矩形、椭圆、自由画笔、荧光笔、序号|已实现|`annotation.ts`、`ink.ts`、`marker.ts`；`annotations.spec.ts`、`ink.spec.ts`、`marker.spec.ts` 覆盖绘制、编辑及历史。|
|3.1 统一绘制入口，右侧选择七类|已实现|`DrawingTools` 在标注、序号面板共享，左栏只有「绘制标注」。`drawing-tools.spec.ts` 验证窄栏、A/B/J/N、参数保留及旧框选打断，原画笔、序号与取色专项通过。|
|3.1 去掉左栏重复图片导入|已实现|`c5c12d5` 移除 `Rail` 导入，顶部、Ctrl+I、拖放均工作（`editor.spec.ts`）。保留文件菜单、空画板和图层加图。|
|3.2 悬停延迟、离开立即隐藏、命中穿透、快速切换|已实现|`f9660a7` 的 `HintProvider` 与定位层 CSS，`tooltip.spec.ts` 5 项和 F 独立 Edge 复验，实测 349/350 ms、首次命中、键鼠交替、菜单与对话框。|
|3.3 动态属性面板|已实现|`Inspector` 分派图片、文字、标注、序号、多选、打码绘制与子层、取色与裁剪。`PresetProperties`、`PresetEditor`、`PresetImage` 分别处理预设整体、窗口和图片。`MultiProperties` 对符合条件的多选图片显示 `ArtCollagePanel`，支持重排、配方和自定义风格。|
|3.3 临时工具返回保持原标签|已实现|`EditorShell` 持有单一当前图片 `{id, tab}` UI 状态，`Inspector`/`LayerProperties` 受控渲染；裁剪、打码、取色及折叠恢复原标签，换图/换项目从「变换」开始。`project.spec.ts` 14 项和 Edge 全量 176/176。|

### §4 打码 · 阶段 2，导出在阶段 6 复验

|需求|状态|证据与下一步|
|---|---|---|
|4 松手提交、改色/强度、删除、撤销重做|已实现|`canvas/privacy.ts`、`core/privacy.ts`、`PrivacyPanel`；去除完成按钮。`privacy.spec.ts`、`privacy-state.test.ts`。|
|4 独立选择、移动、缩放、排序、复制粘贴|已实现|`RedactionLayer` 有稳定复合 ID；`redactionControls.ts`、`redactionGeometry.ts`、`native/clipboard.ts`。`migration` 验证同 ID 组内编辑、重叠层重排、跨图粘贴、万层分页、项目和草稿。|
|4.1 原图采样与同步移动/缩放/旋转|已实现|所有打码层关联一张来源图。`sourceToLocal`、`localToScene`、`protectedSource`；旧图裁剪翻转旋转、整组移动、撤销重做及重开逐像素对照。|
|4.1 删图、隐藏、锁定、重排的关联规则|已实现|来源级联删、随来源隐藏、锁来源阻止编辑、锁子层阻止删除来源。同来源内排序，纯色盖住局部滤镜。见[技术决策](DECISIONS.md)。|
|4.1 导出真正遮挡|已实现，有限制|纯色在空间滤镜前覆盖、局部处理后补绘；`privacy`、`png-area`、`export-formats`。禁止输出未提交打码或带隐藏打码的可见来源。马赛克和模糊无保密保证；项目和草稿含原图，选中导出排除未选的其他图层。|

### §5 文字 · 阶段 1 / 8

|需求|状态|证据与下一步|
|---|---|---|
|5.1 只切模式、画布点击创建、重复点工具不新建|已实现|1D `text`、`attachTextPlacement`、`store.addText(point)`；`text-placement.spec.ts` 实测取消、缩放平移、分数 DPR 和原选择恢复。|
|5.1 创建后聚焦、继续编辑|已实现|`EditorShell` 持久展开、`textFocus` 和 `TextProperties` 聚焦全选，支持双击编辑和会话撤销。`phase3-text.spec.ts`、`phase3-regressions.spec.ts`、`text-placement.spec.ts`。完整中文输入法仍需实机专项。|
|5.2 中英文字体、五类、搜索、实时预览、收藏、回退、字重、授权|部分实现|`text.ts::FONT_OPTIONS` 六个系统字体名，CSS `sans-serif` 回退及 400/700；public/fonts 已收录 15 款原版字体与许可证，尚未接入界面。任务书 10 英文、5 中文候选已完成资源核验，无库管理、受控回退及预览。|
|5.3 6–1000 项目单位、预设、输入、滑块、微调|部分实现|`TextPanel` 数字框、`normalizeText`、`project/schema.ts` 均限 6–600；`engine.ts` 缩放改字号。须同步扩界、补预设和滑杆，再验保存与旧版兼容。|
|5.4 字体、字号、颜色、行距、对齐、粗斜体、下划线、描边、阴影、透明度|已实现|`TextData`、`Layer.opacity`、`drawTextBody`，`text.test.ts`、`phase3-text.spec.ts`。保留文字度量和共享绘制。|
|5.4 字符间距、删除线、独立字重|未实现|须同步测量、渲染、格式校验与迁移，覆盖中文、混排和导出。|

### §6 图层 · 阶段 1 / 2

|需求|状态|证据与下一步|
|---|---|---|
|6.1 显隐、锁定、拖排、重命名|已实现|`LayerPanel`、`store.change/moveTo/reorder`，`phase2.spec.ts`、`phase2-independent.spec.ts`；组成员同步锁定/显隐。2C `layer-references.spec.ts` 覆盖旧混合组、Esc 或撤销取消拖排、混选拖动后只删除实际目标。|
|6.1 顶部删除、移除重复文字按钮|已实现|`c5c12d5`，标题加图与删除，删除独立危险色。`editor.spec.ts` 覆盖锁定混选、忙碌、裁剪、批量撤销。|
|6.1 父子折叠|已实现|`922390b`：组合按段共享折叠，图片下独立折叠打码层。`layer-tree`、`phase3-regressions` 验证键盘、跟随、同 ID 重开与拖排。`preset-child` 验证预设折叠和子图入口。|
|6.2 删除后向下选最近可选层，跳锁、到底清空、多选按最上方|已实现，解除预设例外|普通删除和成功剪切经 `selectionAfterRemoval` 回选与扩组。删除选中的预设会选中释放的全部图片，包括隐藏或锁定的子图，未选中的父层解除后保留原选择。见 `transactions`、`phase2-independent`、`preset-dissolve` 和 `preset-interaction`。|
|6.3 组合/解组、复制、删除、上移/下移、对齐/分布|已实现|已有命令与快捷键或面板入口。2C `fa857e9` 验证 V1 层与组同名时的对齐和组合、打码副本重开、组内控制柄和历史。隔离 WebView2 验证组合合成剪切再粘贴，见[测试](TESTING.md)。限定为命令能力。|
|6.3 画布和列表右键、置顶/底、组内编辑|已实现|`LayerMenu`、`contextActions` 和 `editGroupMember`。`layer-context.spec.ts` 覆盖两入口、组内属性、锁定、交错层序、子层像素、快捷键、历史与拖动取消。|
|6.4 选择性复制圆角、描边、阴影、不透明度、曝光、饱和度、色温|已实现|`layerStyle`、`StylePicker`，跨类型只传透明度，几何、裁剪、打码保持。`layer-style` 验证字段、整批拒绝、历史、旧笔迹、重开清空。|

### §7 预设蒙版 · 阶段 3

|需求|状态|证据与下一步|
|---|---|---|
|7.1 父级、背景、窗口及各自图片|已实现|`PresetMask` 及 V3 归档支持父变换、背景框、图片、打码与窗口。`preset-archive`、`preset-budget`、`preset-render`、`preset-storage` 覆盖校验、合成、编辑器重开和恢复。|
|7.2 合格多选、选择预设、预览、自动分配、调整、应用一步|已实现|`startPreset` 按层序分配 2–100 张可见、解锁、未成组图片。`preset-edit`、`preset-interaction` 验证取消、预览隔离、应用替换最高来源位置、撤销重做和窄窗。|
|7.3 2–10 张各 10 个手工模板，11+ 动态候选|已实现，限 100 张|`ee0abfc`：90 款手工布局、11–100 张动态候选及几何缩略图。`preset-layouts`、`preset-thumbnails` 覆盖边界、唯一性和三种画板。`PresetChooser` 按当前画板、间距和图片几何筛选可用布局。|
|7.4 窗口八柄、独立移动缩放、无重叠穿越、缩小留空、内部调图|已实现|`preset-frames` 验证八柄、擦角和连续碰撞，`preset-interaction`、`preset-child` 验证八个控制点逐一拖动撤销、邻窗不变、透明像素、内部拖图和滚轮缩放。|
|7.5 外接边界随窗口更新、外延四角、等比联动|已实现|`presetBounds` 取窗口并集，`changePresetParent` 重投影。`preset-interaction` 验证四角外侧命中、固定对角、Shift 等比、混选只平移；`preset-render` 对照输出。禁止入普通组。|
|7.6 透明/纯色/等比裁切图片背景|已实现|三种背景可选，图片为独立副本。`preset-child`、`preset-render` 验证改窗时稳定、整体跟随、打码与输出。`preset-storage`、`preset-dissolve` 验证背景锁拦截，解除或删除预设时移除背景，撤销还原。|
|7.7 单击整体、双击/右侧进入、Esc 退出、子图属性|已实现|`preset-interaction`、`preset-child` 验证点窗口并集外的可见背景选中整体、透明对照、按真实层序双击、右栏进入和折叠、子图选择与独立调图、Esc 先结束手势再退出。|
|7.8 增减数量、移除选择、降为普通层、重选模板与分配|已实现，限 2–100 张|所有子图可见且未锁定时经 `PresetCount` 选图、选布局、预览。增加按项目层序追加合格普通图；减少和分离按窗口顺序放回父层下方。`preset-reflow`、`preset-child`、`preset-storage` 覆盖 Esc、应用一步、历史、重开与容量限制。|
|7.9 替换、交换、复用、分离、解散、复制预设与删除保图|已实现|`preset-child` 验证三种换图分别保存重开，`copyPresets`、`preset-history` 验证复制、编号隔离与粘贴。`preset-dissolve`、`preset.spec.ts` 验证解除时合成父子变换、恢复完整图、保留打码、层序和 V3，参考图、预设、拆出图与 PNG 可见区像素对照通过。含预设的选择不能剪切。|

### §8–10 快速创作与素材 · 阶段 4 / 5 / 7

|需求|状态|证据与下一步|
|---|---|---|
|8.1 仅风格散落堆叠、风格加构图|已实现|`applyArtStyle` 在 `artLayout` 前替换所选图片的装饰，散落堆叠和重心构图均允许重叠。失败整批拒绝，成功一步撤销。|
|8.2 配方|已实现|`artRecipe`、`artFrame`、`decorationRender` 组合拍立得、胶片、撕纸、纸胶带、每张图的底色与阴影、倾角、重叠、散落与大小差异。`art-style.spec` 含画布、取色、1×/4× PNG 和重开。素材库联动归 §10。|
|8.3 重新排列、自定义预设|已实现|`rearrangeArt` 保留样式。`ArtPresetDialog` 复用本机参数，独立锁和旧值校验保护写入。`art-presets` 28 单测、5 Edge，Windows 隔离配置重启回读通过。|
|9.1 心、星、数字、字母、自定义轮廓拼贴|未实现|`render.shape` 的心/星只裁单图，缺沿目标轮廓填图。|
|9.2 照片马赛克|未实现|缺目标形状/图片、匹配、数量密度、复用、透明度及高分输出。用独立生成器、分块离屏和少量交互代理，避免逐照片创建 Fabric 对象。|
|10 离线胶带、涂鸦贴纸、相框、纸张、自然、纹理、文字装饰、印章|已实现|16 张[原创图案](../src/library/ORIGIN.md)及[七包 2,957 张](../src/library/sources/README.md)，含 1,880 张 Emoji。逐项保存来源、许可和使用条件。三个站点因再分发限制未收录。|
|10 搜索、收藏、分类、预览、插入、自定义导入/包、风格联动|已实现|`MaterialLibrary` 支持分页、中文和表情检索、来源与许可；`storage.ts` 通过独立 IndexedDB 保存收藏和个人包。`materialLayer` 插入普通图片，艺术拼贴按相框推荐。个人包仅保存在本机。|

### §11 导出 · 阶段 6

|需求|状态|证据与下一步|
|---|---|---|
|11.1 PNG/JPEG/WebP 实际编码与保存|已实现|`export/image.ts`、`formats.ts`、`image_export.rs`，`export-formats.spec.ts`、`export-retry.spec.ts`，`5e3c27f` Windows 两范围三格式共六文件落盘和解码通过。保留编码和失败重试。|
|11.1 顶部三入口直接进对应设置，移除独立设置入口|已实现|`TopBar` 和文件菜单共用三格式；`ExportDialog` 本次入口优先于重试格式。`export-formats`、`export-retry` 覆盖 920×620、取消、失败切换格式和 Ctrl+E 整板 1×。|
|11.2 整画板、选中内容、指定区域|已实现|`ExportDraft.scope`、`exportSelection`、`exportGeometry`；`png-area.spec.ts`、`png-sized.spec.ts` 覆盖画板裁切、缩放和选择过滤。|
|11.3 X/Y/宽/高数字输入、画板内约束|已实现|整数、正尺寸、禁止越界，分配前校验。`png-area.spec.ts` 覆盖最后一个像素和非法区域。|
|11.3 真实合成缩略图、框选/移动/八柄、双向同步、项目记忆|已实现|RegionPreview 和 export-region 回归。复用 `drawProject`，保留可见锁定层、去掉隐藏层，覆盖文字、打码、蒙版、背景；记忆和重试分开。|
|11.4 多图层合并 PNG 并保留相对位置|已实现|LayerMenu 调用 layerPngs，保持原顺序与画板内相对位置，export-layers 验证预设父层背景、单窗口裁剪及打码。|
|11.4 分别导出、自动建目录、名称去重、忽略指定区域、父子输出|已实现|layer_export.rs 限定主窗选目录，逐张创建并编号。browserLayers 使用同源写锁，失败回报进度。|

### §12–13 项目与质量 · 跨阶段

|需求|状态|证据与下一步|
|---|---|---|
|12.1 启动页、快速拼图、自由画布、新建/打开、最近项目|已实现，Windows 专项通过|`main.tsx`、`useRecovery` 先检查草稿，仅明确恢复直达编辑器。`startup`、`startup-create` 共 19 项覆盖五个入口、取消重试和输入隔离。`project/recent.rs` 限十项，点击才重读，浏览器只手动选文件。`--recent` 验证重启未自动打开、移走文件、重开另一项并编辑保存。|
|12.2 仅一个项目和编辑窗口|已实现|`6a358b7` Windows 同会话同配置仅一个 `main`，`instance.rs` 在建窗前互斥。`smoke-recovery.mjs` 验证冷启动竞争、最小化还原、草稿和历史、强退与正常重启。|
|12.3 恢复快照、手动项目安全写入|已实现|`autosave.ts`、`draftStorage.ts`、`useRecovery.tsx`、`project.rs`、`atomic_write.rs`；`phase4-recovery.spec.ts`、`project.spec.ts` 和 Rust 测试。2D `58091e8` 通过 Edge V1→V2 项目与草稿像素对照、隔离 WebView2 草稿恢复和再编辑。保留原子替换、授权失效与失败回退。|
|12.3 关闭/仅恢复/双写配置、自动写项目|已实现，V2 Windows 专项通过|`5e3c27f` 实盘 V2 双写、撤销重做、另存和外部替换后撤销通过。`8a463e9` 文件资格同时核对归档版本与艺术装饰有无，切换资格仍保留草稿期限。V2 已实盘验证，`preset-storage` 验证跨版另存及恢复无授权，原生 IPC 为模拟。|
|13 图片缓存、内存回收、不可见优化|部分实现|素材按内容去重，`collect` 释放 URL 与处理缓存；`drawProject` 跳过隐藏/透明层，`Picture.isOnScreen` 给阴影/外边距留例外。无完整进程树内存回落数据。|
|13 原图和独立缩略图、低分代理、分块|部分实现|LayerPanel 可见行共享独立 72 px 缩略图，打码显示盾牌；取色和滤镜仍有全尺寸表面，取色读回块不能代替分块渲染。|
|13 高分辨率离屏|已实现|`renderImage` 直接按目标矩阵绘制；`png.spec.ts` 三档视图、`png-sized.spec.ts` 尺寸与像素。单边 8192、总 33,554,432 px，单 RGBA 面最高 128 MiB。|
|13 大量图层压力、卡顿、保存可靠性|部分实现|2A/B 已保护新增和修改的容量边界。`reconcile` 每层维护对象，缺 4K→8K 连续导出和多层帧时基线。|
|13 长任务状态、进度、取消|部分实现|`main.run` 显示忙碌文字、任务互斥，草稿 Worker 有超时；无通用进度、主动取消与逐段资源回收。|

## 架构与冲突

1. **目录和版本**：`package.json`、`pnpm-lock.yaml`、`pnpm.cmd list --depth 0`、`tsconfig.json`、`src-tauri/{Cargo.toml,Cargo.lock}` 核实 Node 24.18.0 / pnpm 12.16.1、React 19.3.1、严格 TS 5.9.3、Vite 8.4.5、Tailwind 4.3.5、Radix 1.9.1、Fabric 7.4.0、Zustand 5.1.1、Tauri API 2.13.0 / CLI 与 Rust crate 2.13.1、dialog 2.9.0、fs 2.8.0、Rust 1.100.1 GNU。Vitest 4.1.12、Playwright 1.66.1；未更换框架或依赖。
2. **现有数据流**：`main.tsx` 组织文件任务，`ui/index.tsx` 装配 `navigation`、`Inspector`、`LayerPanel`。`model.ts` 的 `Project.layers` 从底到顶；`core/store.ts` 的 `commit/settleEdit/restore/step` 保留最多 80 步项目和选择快照，脏状态按保存点引用判定。`selectedId` 为最后一个选中 ID，未必是层级最高。工具、视图、交互草案不独立写历史。`canvas/engine.ts` 用 `Picture` 映射对象，`object:modified` 解矩阵后一次 `patchMany`；`render.ts::drawLayer` 供 Fabric、`composite.ts::drawProject`、取色与导出共用。CSS 视口按 `(位置−平移)/缩放` 还原到项目，DPR 仅影响显示。沿用这些边界。
3. **版本与引用**：`project/schema.ts` 校验 V1/V2 的 `assetId/text/annotation/marker` 互斥载荷，V3 另允许 `preset`。`core/references.ts`、`core/copyLayers.ts` 统一类型判别、素材遍历和副本 ID 重映射。旧项目与草稿读取迁移到 V2，紧凑 V1 例外保留。V3 打开及恢复均检查全局唯一所有权与容量，子图和图片背景只能是独立图片。文件授权独立于历史，见[架构](ARCHITECTURE.md)。
4. **保存上限**：V1–V3 最多 10,000 层（V3 含子图和图片背景）、每个图片层 10,000 个打码区、4 MiB 清单、256 MiB 包、1026 项，图片单张 64 MiB/4800 万像素、含历史总计 1.28 亿像素。`checkProjectEdit` 保护提交与预览，超限不改选择、草稿或历史；预设内容变化时完整复核引用和容量。见 `layer-budget`、`edit-budget`、`preset-budget`、`preset-reflow` 和[测试](TESTING.md)。
5. **打码关联，2E 已实施**：按原图局部坐标独立编辑，来源标识与局部标识组成选择键。持久化复用紧凑记录，V2 显隐和锁定用显式标记。删除来源会一并删除其子层，可一步撤销。具体排序、剪贴板与输出限制见[架构](ARCHITECTURE.md)与[用户说明](../README.md)。
6. **几何与艺术分离**：保留普通 `groupId` 和已有快速排版。新增 `PresetMask` 管理窗口、背景与图像引用；分开存窗框、内容变换、背景初始框及父变换，控制框从窗口并集推导。B 的矩阵探针证实仅 `fullFrame` 不能保留内移/缩放。拆分需合成全链变换；变更数量与分离统一走重排预览，移除图保留普通层，应用才写一次历史。艺术配方可共用素材与排版基础，不套用窗口碰撞约束。
7. **原生及性能**：`src-tauri/capabilities/editor.json` 只授权主窗必要事件、对话框及受限读取；写入走定向 Rust 命令。建议批量输出由 Rust 选目录、限制子路径并分张写。最近项目仅保存用户授权范围内的入口信息；草稿恢复后不能复用文件授权。先测量独立配置下多轮导入、编辑、撤销、导出、清空的耗时、帧时、峰值和回落，设内存停止条件再升 8K。旧版 `bundle.active=false`，开发 EXE 与安装包分开验收。

## §14–17 过程要求

|要求|状态|证据与持续动作|
|---|---|---|
|14 八阶段、小里程碑目标/范围/测试/结果|部分实现|[路线图](ROADMAP.md) 与 [阶段 1 计划](PHASE1.md)。历史 Phase 4 继续有效；新排期优先。后续每项附真实记录。|
|15 固定入口与交接|已实现|[HANDOFF](../HANDOFF.md)、[QUICK_READ](../QUICK_READ.md) 和原始计划已建；每节点追加当日报告并同步检查点。会话接近 78–80 轮或 180K–200K 上下文即收尾，先完成小改动和快测，禁止主动压缩。|
|16 分工、隔离与复核|已实现|首次 A 核心、B 画布、C 界面、E 原生各自只读；主线复核差异与风险，后续按文件隔离开发、独测和审查。阶段 5 外部素材许可记录见 §10。|
|17 Pirten 与真实性|部分实现|本会话 OpenCode / Pirten，用户首次请求并另行确认基线入库，持续开发及工具交互已超过 15 轮；未主动压缩或切换模型。客户端实际请求路径和平台并发硬上限未由工具公开，无法证明 `/v1/responses`；不记录凭据。每会话重新核对。|

## §18 终验清单

|序号与目标|状态|已有证据 / 缺少的验收|
|---|---|---|
|1 基础工具|部分实现|旧 Edge 工具用例通过，见 §3 新交互差距。|
|2 独立打码|已实现，专项通过|`312e95b` 见 §4；阶段 6 新的分层输出需再次核验遮挡关系。|
|3 文字创建和输入|部分实现|1D 点击放置、折叠输入、中文多行和历史通过，待真实中文输入法复核。|
|4 删除和右键|已实现|`169d923` Edge 验证删除回选、画布和列表菜单、顶栏防误删、取消框选后按 Delete。隔离 WebView2 验证置底置顶、组内编辑、跨层样式与分步撤销。|
|5 预设创建、编辑、拆分、复制、删除|已实现，预设专项通过|见 §7.1–7.9。`d6fa267` 七份预设 Edge 51/51，含重排、三种换图重开、分离、删除保图及 V3 恢复。预设测试的原生文件 IPC 使用模拟，桌面重启专项未覆盖 V3 预设。|
|6 窗口和整体变换|已实现|见 §7.4、7.5，碰撞、真实指针、父变换、拆分前后像素及极小裁剪的取色和 1×、4× PNG 通过。|
|7 背景填充|已实现|三种填充、固定框、父级联动、锁保护与删除时移除背景见 §7.6。|
|8 艺术重排|已实现，专项通过|`8a463e9` 保留 4A 重排回归，新增配方应用后重排不变色、不丢装饰，撤销重做、保存重开、取色和高倍 PNG 通过。详见[阶段 4](PHASE4_ART.md)。|
|9 素材离线|已实现，Windows 专项通过|`8fe79d1` 隔离 WebView2 模拟断网，2,973 项清单、原创说明、Emoji、相框、WebP 及许可、插入、撤销重做、原图入包、重启与收藏复用通过。自定义包由 Edge 跨进程验证。|
|10 字体预览和中文回退|未实现|补缺字、断网、混排与输出比对。|
|11 多层输出|已实现|export-layers 验证合并、分层、预设整体、子图像素及拒绝、取消、写入失败。|
|12 区域预览和输出一致|已实现|export-region 对照画板合成、八柄与实际导出像素。|
|13 自动保存、恢复|已实现，Windows 专项通过|`5e3c27f` 实盘 V2 双写、强退重启恢复、关闭取消及模拟关闭失败通过。`d6fa267` Edge 迁移、恢复与模式 46 项及启动保护通过。V3 实盘双写与强退恢复、大项目耗时待测，仍有校验至系统替换间的短暂竞争窗口。|
|14 大项目流畅|风险|已有容量拦截与单项 4K 验证，待连续压力和内存回落实测。|
|15 安装、启动、卸载|未实现|`d6fa267` 的 Windows 开发 EXE 启动及重启专项通过，构建使用 `--no-bundle`。安装包的安装、启动、卸载及签名均未验证。|

最终交付还需与同一版本匹配的 Windows 应用、源码、条件允许时的安装包与便携版、测试报告、最新双入口及开发文档。当前仅验收到表中所述范围。
