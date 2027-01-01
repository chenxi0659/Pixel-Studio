# Pixel Studio 架构

React 组件读取 src/core/store.ts 的 useEditor（Zustand create<Editor>），公共合同见 src/model.ts。project 是唯一可序列化事实源，layers 从底至顶。不可变文档共享未改动图层，最多 80 步，选中项随事务恢复，素材独立于历史。高频变换由 Fabric 缓存，结束一次 patch。视口与选择不单独进入历史。

| 模块                                         | 接口与归属                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| src/ui                                       | C，EditorShell 接受 Actions & {children:ReactNode}，children 是填满中央区的画布                                                                                     |
| src/canvas                                   | B，Workspace 无 props，订阅 store，负责交互、视口与坐标及测试                                                                                                       |
| src/native 与 src-tauri                      | E，`pickImages()` 选择图片，`saveImage(blob, format)` 返回原生保存结果或浏览器下载标志，`listenDrop(onDrop)` 同步传递延迟读取函数，`copyPng(render)` 请求系统写入。 |
| src/assets、src/export、src/core、入口与配置 | 主维护。src/assets/index.ts 的 getAsset(id:string):Asset，同步取得已解码原图。离屏按画板裁切                                                                        |
| tests                                        | 独立验收                                                                                                                                                            |

client 坐标减容器左上角得到 CSS 视口坐标，视口 = 项目 × zoom + (view.x, view.y)。DPR 只用于显示缓冲。原图先减半尺寸，再按图层宽高比例缩放到中心局部坐标，按 rotation 顺时针旋转后平移至 (x,y)。1× PNG 直接使用项目坐标，画板左上角固定 (0,0)。初始 1920×1080，透明，宽高为正安全整数，超大画板缩放下限随视口适应比例降低。适应窗口与手动缩放由 store.zoomTo 基于中央容器尺寸计算。

验收覆盖 4K 三档缩放像素一致、透明非标画板、画外裁切、文件拖放、属性同步与拖动撤回，详见 PRODUCT 第 14 节。

## 2.0 阶段 3A/3B · 临时几何与布局

- `model.ts::PresetDraft` 保存父局部窗口、独立图片变换和初始背景框。`core/preset.ts` 按传入顺序等比覆盖旋转后的窗口，父级只接受平移和等比缩放。`presetFrames.ts` 沿手势路径判断各轴交叠时间，接触时贴齐，极近的事件用双精度浮点数的整数系数比较。移窗带图，缩窗只改边界。拆分先合成内移、内部缩放与父变换，再用 `fullFrame` 还原未裁剪图片。当前只处理临时对象，未写入项目。
- `core/presetCatalog.ts` 包含 2–10 张的 90 棵行列分区树。`presetLayouts.ts` 对 11–100 张枚举可行行列数，按最短边降序、最坏长宽比上界升序选均衡网格；封面先留约 2/5，再按实际剩余区域选网格。`presetPartition.ts` 递归计算子树下限，按权重分配像素，余数相同时按声明顺序。去重对四边坐标副本排序，保留首个候选的装配顺序。`ui/PresetThumbnail.tsx` 只画几何，不读素材。

## 2.0 阶段 3C · 预设引用、复制与存档

- `Layer.preset` 是 V3 独有的互斥内容。`PresetMask` 在 `PresetDraft` 的局部几何外保存背景。顶层几何由 `presetGeometry` 从窗口并集投影，读入时要求数值一致。`schema.ts` 在向下验证前限定子图和图片背景为无组的普通图片，旋转绝对值小于 360°；顶层沿用旧限制。按索引顺序遍历点列、打码与窗口，拒绝序列化后会变成 `null` 的空位。顶层、子图和背景图片ID 全局唯一。
- `core/references.ts::imageOwners` 先列图片背景，再按窗口顺序列子图，包含不可见项。素材按内容 ID 去重，历史、剪贴板、归档与打码标记都覆盖这些图片。`copyLayers` 逐图深拷贝、重分配标识，整批尝试平移 24 px；父级重新投影失败时依次尝试单轴、原位。`store.append` 按新增内容选择 V3，版本与图层经同一次预算检查并进入同一条历史。普通文档仍写 V2，紧凑 V1 例外保留。
- `manifest.ts` 对 V1/V2 丢弃同名 `preset` 扩展，无打码标记时移除所有 `layerState`。V3 内容发生变化时，`budget.ts` 完整校验引用、清单、素材与 ZIP 大小。草稿仍是版本 2 的 IndexedDB 记录，内部可承载 V3 包。`prepareProject(bytes)` 在解码、激活文件授权和换文档之前完整验证 V3。拆除最后一个预设后仍为 V3。

## 2.0 阶段 3D · 投影与合成

- `drawLayer` 将预设交给 `presetRender.ts`。Fabric 根据实时对象矩阵、视口和 DPR 传入画板变换；`drawProject` 在平移至普通图层前保留画板变换，导出直接传入区域、适配和倍率的计算结果，取色使用单位变换。只支持父级平移和等比缩放，输出可分别缩放两轴。局部点先在 JS 中计算父级投影，再映射到设备像素，避免从已被 Canvas 舍入的动态控制框中心反算固定背景。
- 固定背景先画，窗口按存储顺序独立裁切。各窗口边缘和轴对齐图片框在设备像素上分别取整；改变窗口大小不会重新拟合图片。`fitPresetBackground` 用原图片框等比覆盖初始背景框，存档与合成共用尺寸校验。子图沿用普通图的裁剪、打码、调色、装饰。父级半透明时 `compositeSurface` 仅分配与当前输出相交的整体外框，合成后一次施加透明度，异常时释放缓冲和恢复上下文。
- `export/selection.ts` 对每个可见窗口和背景分别与画板求交，再合并边界。`hiddenCoverError` 检查输出集中的可见来源及其打码。Fabric 即使所有窗口移出视口仍检查背景。

## 2.0 阶段 3E · 预设创建、编辑与写入

- `PresetChooser` 选择布局后，`core/presetCommands.ts` 把临时父层放在 `presetEdit`。`presetLayers` 按原层序在最高来源的位置预览，应用时同一函数生成待提交图层，连同 V3 版本、选择一次提交。取消清除临时状态；预览和手势不改 `Project`，不触发草稿。`keys.ts`、`main.tsx` 与菜单共同限制编辑期间的文件和结构操作。
- `canvas/presetControls.ts` 使用当前视口映射八个窗口控制点。`presetGesture` 存按下时的父层，拖动按起点计算，连续滚轮合并提交。正式编辑时 `store.step` 根据父层和图片 ID 恢复活动窗口。`presetParent.ts` 限制整体变换，单选仅平移和等比，混选仅平移；`WorkspaceCanvas` 命中范围包括窗口并集之外的可见固定背景。
- 父层、窗口和图片分别使用 `PresetProperties`、`PresetEditor` 和 `PresetImage`。`PresetRows` 以父 ID 和窗口 ID 定位，子图不进入顶层选择。`showPresetRedactions` 可针对当前子图或所有子图及背景，保留锁。替换图片背景前逐步检查图片锁与打码锁。3F 前 `store.remove` 拒绝含预设的剪切与删除。
- `project/writePolicy.ts` 根据实际归档版本和已授权文件的 `formatVersion` 判断写入资格。V2/V3 互换只自动写草稿，手动保存要求重新选目标；撤销、重做均重算。恢复草稿不继承同名授权。V1 手动转换及紧凑旧稿策略保持原有行为。

## 2.0 阶段 3F · 数量、换图与解散

- `PresetCount` 通过 `Layouts` 预检并选择布局。`presetReflow.previewReflow` 保存原编辑、移入的普通层 ID 和已还原的移出图到临时 `PresetEdit.reflow`，使用 `create` 的手势与历史保护。`layoutWindows` 以原背景框重新排版。`engine` 在进出重排时即使父 ID 不变也重建层栈，预览中的调图只刷新父层。取消恢复原编辑，应用经 `presetLayers` 一次提交。
- `changePicture` 在正式编辑中替换、交换或复用，按目标窗口重新铺满；复用通过 `copyLayers` 独立分配图片及打码 ID。`replacePresetStack` 在父层下方按窗口顺序插入移出的图片，移入的普通层从原位消失，其余层相对顺序不变。`releasePicture` 合成父层显隐、透明度和图片变换。
- `store.remove` 遇到父层时原位放回全部完整图片并移除背景；混选中的普通层照常删除。解除选中的父层后选中释放的全部图片，解除未选中的父层则保留原选择。父锁、背景锁、普通图及打码删除限制和保存预算在整批提交前检查。含预设的剪切拒绝。
- 重排沿用实际父变换校验完整图；复制整批试移时也验证图片背景。换图来源同时记录目标、来源图片 ID 和选项，历史使任一失效时在按钮失效前处理焦点并清空选择。数量选择按 100 张分页，选中集合跨页保留。
- `render.ts::sourceSpan` 在 JS 中先把小于 1 的内部倍率与裁剪比例合并，再交给 Canvas，防止极小裁剪先溢出而绘制为空。放大倍率留在翻转矩阵中，沿用原图重采样路径。原图和预设图片共用。

## 2.0 阶段 3G · 启动与最近项目

- `main.tsx` 在首次渲染前初始化主题，依次处理 `checking`、`start`、`layouts`、`editor`。明确恢复直接进编辑器。自由画布沿用初始空项目，新建通过 `blankProject` 校验尺寸。启动拼图在读取文件前校验数量，整批提交导入后复用 `PresetChooser` 布局弹窗。编辑器快捷键、剪贴板导入和外部拖入只在 `editor` 可用，浏览器阻止拖入导航；原生窗口加载时重置文件拖放许可。
- `useRecovery` 在丢弃超时后重新读库并用 `checkBackup` 分块核对。若结果不明且仍有可恢复副本，`recoveryGuard` 在原生关窗与 `beforeunload` 保护它，直到确认跳过、核实删除或交由已恢复的未保存项目。暂停自动保存时不显示自动写入目标。
- `project/recent.rs` 在配置目录下以 `pixel-studio-recent.json` 保存最多十条路径。启动只读索引，IPC 仅列出会话 ID 和文件名。点击后重新检查本地路径、链接、文件类型与大小，再分配候选凭据。项目完整解码后才激活；失败释放暂存素材。激活和手动保存更新顺序，自动写入不更新。读取索引遇到非缺失错误时仅使用本次内存列表。

## 2.0 阶段 4A · 艺术重排

- `MultiProperties` 通过 `canCollage` 过滤多选图片。`ArtCollagePanel` 在组件内校验倾角和散落范围，点击时生成种子，调用 `store.rearrangeArt`。`core/artLayout.ts` 先按 ID 排序再用种子洗牌；堆叠采用螺旋，重心构图先放主图，再将其余图片投向环形或螺旋上的目标位置。
- 旋转后的占用范围由 `visibleBounds` 计算，包含固定像素的装饰和阴影。空间不足时二分缩小。重心构图从主图中心保护区四侧选择最近可放置的位置，只有比较各侧时才允许浮点舍入误差。检查描边和 `fullFrame` 后只回填选中图片原来的层位。`commit` 负责预算、历史和草稿；原有图片、素材、项目版本规则不变。

## 2.0 阶段 4B · 风格配方

- `artRecipe` 校验九项独立参数。`applyArtStyle` 在布局前按画板短边及平均面积计算外边距，给选中图片替换装饰。`rearrangeArt` 直接使用已有图片。两者共用 `arrange`，按原层位一次提交。`artFrame` 生成固定撕纸轮廓、胶片孔、拍立得框及纸胶带，`decorationRender` 在同一离屏层完成合成。取色、画布和导出共用。
- `artFrame` 与 `tape` 是 V2/V3 图片装饰可选字段。`archiveHasArt` 遍历普通图片、预设子图和图片背景，以不可变项目为键缓存。打开和保存文件时记录是否有艺术装饰；越过这一边界时，手动保存重选路径，双写只写草稿。文件资格独立于项目历史。

## 2.0 阶段 4C · 本机风格

- `ArtPresetDialog` 每次打开都通过 `ui/artPresets.ts` 读取 `pixel-studio:art-recipes:v1`。列表最多 30 条，精确名称去重，九参数复用 `isArtRecipe`。读取受限、记录损坏、有效空列表分别处理。写前对照原始字符串，成功后才更新列表。载入经 `makeDraft` 填表，使用时生成新种子，保存和载入不接触文档或草稿。
- 同名 Web Lock 内比较原值并替换，锁忙或读写失败保留列表。新名称合并连续空白，拒绝不可见控制字符；旧名称必要时以码点呈现。`autosave.update` 切换文件资格时撤销旧任务，沿用同批未保存编辑的 10 秒调度期限。

## 2.0 阶段 5 · 离线素材

- `verifyCollections.ts` 构建时按 `sources/reviewed.json` 验证 `public/materials/` 下的逐文件摘要、图像与许可引用、唯一 ID、总量上限。`collections.ts` 经应用同源路径获取七份清单，缓存成功的元数据，失败包重开时重试。`MaterialLibrary` 每页 48 张，缩略图延迟解码，展开时才读许可文本。`materials.ts` 保留位图原字节，SVG 按设计尺寸转为 PNG；项目重开不依赖内置清单。
- `library/catalog.ts` 与 `review.ts` 由 Vite 的 `verifyLibrary` 核对，来源见 [ORIGIN](../src/library/ORIGIN.md)。`images.ts` 静态收录 SVG 字符串，预览用 `img`，插入才按设计像素生成 PNG。`main.insertMaterial` 在文件互斥区内调用 `materialLayer`、`importLayer` 和一次 `add`，失败回收未引用素材。普通图片也从已校验字节创建 `File`，磁盘路径失效后仍可存档。内置图案初始倍率最多 1/4，手动放大后由原图重采样。
- `MaterialButton` 在工具栏和艺术拼贴面板共用，`EditorShell` 持有 `MaterialLibrary`。推荐从表单的 `frame` 派生。素材包经原生或浏览器 `pickImages` 选择，`previewFile` 顺序校验和缩图，不注册为项目原图。`storage.ts` 的独立 IndexedDB `pixel-studio-library` v1 在同一事务读取最新索引和包、更新、等待提交。收藏写索引，删包同时清理对应收藏。插入时重读本机原件，项目仅依赖自身的打包文件。个人库和草稿共享同源存储配额。

## 原生与测试边界

src/native 另提供 guardClose，在 Tauri 关闭请求中判断未保存状态及文件任务。浏览器关闭通过 beforeunload 提示。src-tauri/src/image_export.rs 的 save_png、save_jpeg、save_webp 接收二进制请求，保存目标由系统对话框决定。没有开放 shell、通用写入或全盘静态路径权限。tests/renderer.ts 将渲染器与素材模块通过同一模块图加载，避免开发服务器热更新生成两份缓存。

### Windows 启动（§12.2）

`src-tauri/src/instance.rs` 在 Tauri 创建窗口前获取 `Local` 命名互斥量。作用域来自 WebView2 数据目录的规范路径摘要；开发和 CI 有独立目录，显式相对路径先按 EXE 目录解析。主线程持有句柄到退出。在 `setup` 中给 `main` 加带 PID 的窗口属性。重复启动等待互斥量或枚举匹配属性和 PID 的窗口，最小化才还原，优先请求聚焦其活动弹窗，Windows 拒绝前台请求时尝试闪烁提示。首进程尚未建窗或正在退出时最多等 6 秒，超时退出以免重复创建编辑器。该机制不传递文件、参数或文档状态；浏览器仍由 Web Lock 保护草稿。

## Phase 2 公共约定

主智能体维护 src/model.ts、src/core、src/render.ts、src/export、入口和全局配置。B 管 src/canvas，C 管 src/ui，E 管 src/native 下剪贴板模块，F 独立 tests，G 只读。每个模块在独立分支或专属文件内工作。验收包括真实交互、旋转非等比裁剪、蒙版像素、批量撤销、锁定与组合、剪贴板和原有回归。

- selectedIds 按选择顺序，selectedId 为最后一个。selectMany 自动扩展组，toggle 切换整组，空集合取消。锁定或隐藏层可从面板选中，但不参与画布交互。组合用同一 groupId 扁平表示。remove、duplicate、reorder 对已选中的 id 批量生效。patch 单层，patchMany 按 id 一次性提交。align 取旋转后外框，单选对齐画板。snap 默认开启，Alt 暂停。
- src/render.ts 提供 drawLayer(ctx:CanvasRenderingContext2D,layer:Layer)，在以图层中心为原点、宽高为 layer.width/height 的局部坐标中绘图。图片分支按素材 ID 读取解码原图。调用者负责外部位置、旋转、透明度。Fabric 若用旧对象尺寸需按对象尺寸传参。flipX/Y 只翻转图像内容。maskAngle 为角度，innerZoom 为倍率，innerX/Y 为相对图框宽高的平移比例（0.1 即向右或下偏移 10%），均在局部坐标。
- crop 是相对原图的归一化矩形，未翻转方向，默认 0,0,1,1。src/core/crop.ts 导出 fullFrame(layer:Layer):Layer 反推未裁剪几何，cropFrame(full:Layer,crop:Crop):Layer 生成裁后图层。cropDraft 非空时进入裁剪模式，B 使用 fullFrame 显示完整原图（保留翻转，暂不显示蒙版和内部变换），并绘制拖动裁剪区域，setCropDraft 传未翻转归一化原图坐标。cropRatio 是输出图框宽高比，null 自由；setCropRatio 在 store 中自动居中裁切到指定比例。Enter 应用、Esc 取消由主入口处理。仅 applyCrop 一步历史。C 提供裁剪入口、比例、应用/取消与恢复原图框，以及蒙版、内部缩放平移数值。手势通过 canvas 执行。
- 主入口绑定 Ctrl+A/G/Shift+G/C/X/V、C 裁剪、Enter、Esc、Delete、方向等。剪贴板优先粘贴外部图片，内部保持编辑参数。

### Phase 2 验收后的实现落点

- 裁剪状态与几何：src/core/crop.ts 的 fullFrame/cropFrame 以未翻转原图的归一化 Crop 为合同；src/canvas/crop.ts 处理旋转对象的指针裁剪、固定比例与 Shift 重画。cropDraft 只在 store 中，不进入 Project；应用裁剪才生成一步历史，取消不改变历史。
- 蒙版与内部图像：src/render.ts 的 drawLayer 同时服务浏览器预览和 1× PNG 导出；剪切路径随 maskAngle 旋转，innerZoom/innerX/innerY 只改变蒙版内的图像。src/canvas/innerMove.ts 将 Ctrl+Alt 拖动合成一个事务。10 种形状定义在 src/model.ts 的 Mask。
- 选择、组合与布局：组合用扁平 groupId 表示；selectMany/toggle 自动扩展组，组内 visible/locked 原子同步。src/core/layout.ts 计算旋转后的对齐边界与等间距。历史事务保存选中项。
- 吸附与排序：src/canvas/snap.ts 在 5 屏幕像素阈值内吸附画板与其他可见图层的边和中心线，Alt 临时关闭；src/ui/LayerPanel.tsx 的拖拽排序与 src/core/store.ts 的 reorder 同属一个可撤销事务。
- 剪贴板：src/native/clipboard.ts 保存内部图层快照（引用原图，不复制数据）并重映射 id/groupId；存在外部图片时优先粘贴图片，锁定图层不能剪切。
- 忙碌状态与快捷键：src/main.tsx 的 actions.busy 用 getter 读取 busyRef，避免导入结束到 React 重新绑定 effect 之间的旧闭包吞掉 1/0 等快捷键；running ref 仍防止并发长任务。回归测试在 .operation 移除的同一次 MutationObserver 回调里同步派发 keydown。
- 忙时互斥：src/ui/index.tsx 的 EditorShell 在 actions.busy 为真时给根节点加 inert 和 aria-busy，文件任务（导入、导出）期间由浏览器阻断 shell 的指针、焦点与修改；键盘仍由 src/core/keys.ts 的 actions.busy 门控。Radix 菜单 portal 挂到 body，不在 inert 子树内，所以 TopBar 的四个编辑菜单项和帮助项还显式按 busy 禁用，并有 portal+drop e2e。
- 蒙版内移的指针归属：src/canvas/innerMove.ts 只在单选、带 mask 且 findTarget 命中该对象的 Ctrl+Alt pointerdown 上 preventDefault/stopImmediatePropagation；其余点击交给 src/canvas/engine.ts 的 Ctrl/Shift 选择切换。

## 2.0 阶段 2G/2H · 右键菜单与样式

- `canvas/contextMenu.ts` 按真实层栈从上到下查找命中对象，锁定对象挡住下层，打码命中复用画布选择几何。`canvasContextTargets` 用原生事件作弱键传给 `ui/LayerMenu.tsx`；列表从当前行取命中 ID。菜单校验项目引用、选择引用、工具与忙碌状态。`layerActions.ts` 区分成员级属性、扩组后的结构操作与同来源打码子层，命令仍交给 store。`editGroupMember` 不改变文档，文字复用聚焦请求。输入框保留原生右键行为。
- `core/layerContext.ts` 记录活动指针，跨入口阻止拖动中换选。`WorkspaceCanvas` 对 Fabric 7 的文档监听按指针分流，在窗口捕获阶段完成归属指针释放；失焦、取消、交叠按键或 Esc 时在 `syncing` 下恢复几何并清理框选。普通点击和右键命中前先提交属性输入。顶栏与图层菜单共用 `guardMenuRelease`，避免 Radix 把非主键释放转成命令。列表取消排序保留捕获至交叠按键全部释放。
- `core/layerStyle.ts` 只捕获可复用的数值、开关和颜色，`StylePicker` 选择字段，`documentEpoch` 变化清空。`compatibleFields` 限定每种目标，`styleChanges` 仅生成有实际差异的更新；`patchMany` 统一校验、保存预算和历史。文字描边外扩变化时重测，笔迹沿用原中心线，旧项目尺寸小于笔径时取零跨度。项目存档格式不变。

## 2.0 阶段 2F · 图层面板

`ui/layerTree.ts` 逆序扫描真实层栈，为同组的每个连续段生成标题，段间共享计数、选择、锁定、隐藏与打码风险。`useLayerFolds` 在 EditorShell 保存带类型前缀的折叠键；提交替换文档后 `documentEpoch` 递增，清空折叠并重置列表。组内单选或打码目标变化时只展开所需分支，`LayerPanel` 滚动到目标并保留焦点。展开标题只接收段首落点，折叠标题按上下半部映射到段首或段尾；仍由 `moveTo` 提交。

## 2.0 阶段 2E · 关联打码层

- 文档按来源图保存 `Layer.redactions`，顺序从底到顶。`core/references.ts` 由来源 ID 和图片内唯一的局部 ID 派生 `RedactionLayer`；`redaction:来源ID:局部ID` 只用于编辑器选择，持久 ID 不允许冒号。`resolveRedaction` 用当前快照解析，不把来源副本、派生键或 Fabric 对象写入项目。普通选择扩组，单选打码层不扩组。绘制工具的 `privacy.activeId` 是当前图片的局部 ID。
- `core/redactionEdits.ts` 负责修改、复制与按逆变换微移。`store.ts` 单独处理子层的删除、排序、锁定、剪切预检和历史，通用 `patch` 与 `patchMany` 拒绝替换 `id`、`assetId`、`redactions`。复制来源会重新分配层和局部 ID；只复制子层时 `native/clipboard.ts` 保留参数快照，目标由粘贴时的单选来源或子层确定。剪切后整组选中时允许一次原位回贴，订阅项目和选择的首次变化使目标失效，视口不影响回贴。
- `project/manifest.ts` 仅在 V2 清单明确标记 `redactionLayers:1` 时读取局部 `layerState`（`hidden`、`locked` 只存 true）。无标记时剔除同名扩展，防止隐藏旧遮挡。`pack.ts` 在有状态时写入标记；`budget.ts` 检测图片从无到有或从有到无的状态变化并重算清单。每图仍保留 10,000 个打码区域。两处区域列表由 `RedactionRows` 每页挂载 100 项，跟随选择与重排。
- `canvas/privacy.ts` 处理绘制；`redactionControls.ts` 处理选择、移动和四角缩放。`redactionGeometry.ts` 在未翻转原图坐标下计算，矩形独立缩放两轴，画笔沿原图像素对角线等比缩放中心线，笔径取整并受固定端与图边距离约束。`redactionShape.ts` 为命中和绘制提供同一外扩边界。组内双击进入；重叠区优先当前明确选中的子层。预览只写临时 Picture 或叠加画面，主指针释放时提交一次，Esc、失焦或主指针丢失取消。`redactionGesture` 只存在于编辑器，顶栏和 `main.tsx::run` 在此期间阻断导出。
- `privacy.ts::protectedSource` 从原图生成受保护缓冲，先遮挡再做空间滤镜，局部滤镜后再覆盖纯色，预览、裁剪、取色与输出共用。`export/image.ts` 在编码前检查实际输出图层集；可见且有透明度贡献的来源存在隐藏打码时停止输出。画板和区域范围保守检查所有可见来源，选中范围检查实际选中的来源。单独的子层没有脱离来源的输出像素。

## Phase 3 首批 · 单图打码（历史，现行规则见 2E）

公共模型见 src/model.ts。仅对单选、可见、未锁图片开启 privacy 状态，独立于 tool（进入时 select）。区域附着原图，坐标归一化 0..1，未翻转。矩形用 Crop，笔迹用 points，brushSize 为原图像素直径 2..300，strength 为模糊半径或马赛克格宽 2..80 原图像素，color 为 #rrggbb。默认 solid、rect、#111111、16、40。activeId 非空时 configurePrivacy 调整已有区域，每次确认一步历史；选 null 或切换 kind 开始新区域。画完自动选中新区域，继续画则追加。删除、撤销、重做可用。Esc 退出，R 开启，Delete 删除选中区域。

主智能体维护模型、store、渲染、快捷键、集成。B 只写 src/canvas，手势拦截、反馈、选区指示及坐标测试。C 只写 src/ui，打码入口、模式面板、参数、区域管理与说明。F 单独编写 tests/privacy.spec.ts。G 只读。主入口渲染用 src/privacy.ts 的 protectedSource(layer:Layer,image:HTMLImageElement):HTMLImageElement|HTMLCanvasElement。裁剪预览也必须调用该接口。缩略图不得泄露原图（有打码时用图标代替）。保护只作用于当前图层，模糊/像素化不可当成安全遮挡，项目保留原图。验收需验证图层锁定、逆变换、一次手势一步历史、真实 PNG 像素和原回归。

## Phase 3 · 可编辑文字图层（2026-12-25）

- 合同：src/model.ts 的 TextData 描述纯文本内容、字体、字号、颜色、粗体/斜体/下划线、对齐、行间距，以及可选背景/描边/阴影及参数。Layer 使用可选 text?: TextData 与 assetId?: string（文字层无图片素材）。Editor 增加 textFocus: {id,seq}|null 及 addText、setText、beginTextEdit、updateTextDraft、endTextEdit、requestTextEdit、consumeTextFocus。文字层复用普通 Layer 的 x/y/width/height/rotation/opacity/visibility/group，不新建第二套图层模型。
- 布局与绘制：src/text.ts 的 normalizeText 规范化范围（fontSize 6..600、lineHeight 0.6..4、strokeWidth 0..40、shadowBlur 0..100、offset ±100、#rrggbb 小写）；textLayout 逐行用 Canvas TextMetrics 的实际 ink 边界加 textPadding(text)=max(8,fontSize/6) 与描边外扩计算图层框。drawTextBody 是预览（engine.ts Picture._render 与 render.ts drawLayer）和 1× 导出的唯一文字绘制入口：背景铺满图层框，文字按对齐与行距绘制，描边、阴影、下划线顺序固定。不硬 clip，阴影可超出图层框。
- 阴影与缩放：Canvas2D 的 shadowBlur/offset 按设备像素解释，不随视图 CTM 缩放。textShadowScale(ctx) 读取 getTransform() 两轴长度：offset 按轴缩放，blur 取 sqrt(x*y) 几何平均。fit≈47.1%、75%、100% 下预览与导出按 view 映射一致（e2e 误差 ≤3 CSS px）。非均匀 CTM 的 blur 为近似值。已接受限制：拖拽缩放时 CTM 还含临时对象 scale，阴影会在拖动中随临时缩放放大，松手后按固定的 shadow offset/blur 重绘而略回缩；导出始终使用最终参数。缩放只改 fontSize，不同步改 shadow/stroke 数值。
- 文字编辑与历史：2.0 阶段 1D 起，`addText(point)` 只在文字模式下接收有限的项目坐标，以该点为中心创建默认文字、选中新层、回到选择工具并发出 `textFocus`。textarea onFocus 调 beginTextEdit 保存快照，onChange 只 updateTextDraft 更新 project/dirty，blur/End 调 endTextEdit 将整个输入会话合并为一步历史；会话中的样式改动会先 settle 再作为独立一步 commit。textFocus 是带 seq、消费即清的一次性聚焦信号，不属于文档、不进历史。文字修改后 textLayout 重新计算图层框；内容与样式均经 normalizeText。
- 组内编辑：双击已成组的文字时，engine 用 searchPossibleTargets 找组内实际 Picture 再 requestTextEdit；它临时把 selection 缩为该成员但保留 groupId 与 textFocus，避免 selectMany 扩成整组而隐藏 TextPanel。src/core/selection.ts 的 expandGroupSelection 供方向键、剪贴板 copy/cut、store.selected() 的删除/复制/排序/对齐/解组及 LayerPanel 的上下移边界判断与拖拽落点排除共用，保证单成员选中时整组生效；canvas 普通 pointerdown 若该组尚未整组选中会先恢复整组选择再开始 Fabric 变换，避免静默拆组。regroup 允许对单成员残留组 ungroup，避免孤儿组。组内 inline 编辑时，TextPanel 的位置、旋转、不透明度是对象级属性，只改该成员；TextPanel 顶部有「组内编辑」提示，说明哪些字段只改当前文字、哪些命令仍作用于整组。LayerPanel 的上下移边界与拖拽落点同样用 expandGroupSelection 按整组判断。
- 缩放与样式：文字角点缩放不拉伸字形缓存。object:modified 取 scale 偏离 1 更大的轴计算 fontSize factor，normalizeText→textLayout 重算 width/height，与 x/y/rotation 一并提交一步；Shift 等比缩放同样处理。TextPanel 的背景/描边/阴影颜色控件在对应开关关闭时 disabled，避免改色静默启用特效并多一步撤销；锁定文字只显示锁定提示。
- 互斥与入口：store.current() 不返回文字层，selected 为文字时 beginCrop/beginPrivacy 无效果，裁剪与打码入口禁用；文字层无 assetId，不参与素材回收。T 与 Rail 的「添加文字」按钮切到 `text`（crop/privacy 模式拒绝），保留当前选择，Esc/V 返回；LayerPanel 标题在 2.0 阶段 1B 改为加图、删除，仍用 Type 图标和 aria-label 标示文字图层。textarea 聚焦时全局快捷键让位原生输入，blur 后恢复。
- 验收：tests/text.test.ts 的 9 条单测覆盖文字状态、布局、规范化、缩放、历史与组级命令；tests/phase3-text.spec.ts 12 条与 tests/phase3-regressions.spec.ts 7 条端到端覆盖真实输入、样式、对齐行距、三特效、移动/缩放、复制/排序/锁隐删、裁剪打码互斥、预览导出、多档阴影缩放与组内编辑整组命令。完整实测见 TESTING.md。

## Phase 1 · 1C 临时工具返回

- `src/ui/index.tsx::EditorShell` 持有 UI-only 的 `{id, tab}` 图片属性状态，`ImageTab` 联合类型定义在 `src/ui/Inspector.tsx`。状态不进入 `Project`、自动保存或历史快照。
- `Inspector` 在裁剪、打码和取色时会替换属性视图，右侧折叠时会卸载整个 Inspector；两种卸载都不会丢失 EditorShell 中的标签。单选图片 ID 变化时重置为 `transform`，当前实现依赖 `loadProject/reset` 先清空选择，因此同 ID 重开也会重置。
- 不给整个 Inspector、侧栏或 LayerPanel 加 key；图片属性子组件仍按图片 ID 保留局部重挂载边界，图层列表 DOM 保持稳定以保护未选中行的指针捕获和拖排。
- `tests/project.spec.ts` 覆盖三类临时工具、折叠下裁剪/打码/取色、换图、同 ID 重开、不同项目、无历史副作用以及未选中行直接拖排。

## 阶段 1D · 文字落点

- `engine.ts` 依次安装导航、`attachTextPlacement` 和其他画布交互。文字模式保留选择但隐藏控制柄，导航先处理空格和中键，文字模式拦截普通选择、双击与变换。主指针左键按下后捕获；移动超过 4 CSS px（含合并采样）、捕获中断、失焦、平移、切换工具/视口/项目均取消本次落点。
- 松手在工作区内才按 `toProject` 反算中心，不乘 DPR，不裁到画板。`EditorShell` 收到 `textFocus` 才打开折叠面板并保持展开，`TextProperties` 聚焦、全选并消费序号。二者都在布局阶段执行，避免首个按键抢先触发快捷键。折叠变化不会影响已提交的项目坐标。双击已有文字复用展开逻辑。
- 键盘打开帮助等弹窗时，焦点变化中止指针捕获，松手另查模态状态。按 T 中止尚未提交的 Fabric 框选，下一次正常 `mouse:down:before` 恢复框选；旧手势的 `mouse:up` 结束后恢复文字光标。

## 阶段 1E · 统一绘制

- `ui/DrawingTools.tsx` 只显示在新建标注或放置序号面板内。激活项来自 `tool` 和 `annotationStyle.kind`，既有图层仍只编辑自身属性。左栏入口沿用 A 的规则，B/J/N 保留。`EditorShell` 沿用临时展开逻辑。
- `store.configureAnnotation` 离开某种笔时缓存该笔样式，返回时恢复。`replaceDocument` 清空缓存。样式不进入项目、草稿或历史。`engine.sync` 进入文字、取色或绘制时停掉之前的框选，`navigation` 在旧手势结束时复位光标。

## 阶段 1F · 删除后的选择

- `selection.ts::expandGroupSelection` 按层 ID 和组 ID 建索引，保留显式选择顺序，主选放末尾。`store.remove` 对实际目标整批判锁，过滤已删 ID，并将 `selectionAfterRemoval` 的结果送进同一次 `commit`，不额外触发 `selectMany`。选择计算的时间和额外空间随图层数与选择数线性增长。
- 如果删除不涉及原选择，保留原顺序（包括空选、组内文字单选）。否则以删除前最高被删成员为界，向下找可见、解锁、组内无隐藏或锁定成员的候选。候选所在组可以跨越删除位置，扩组后仍以命中者为主选。
- `native/clipboard.ts` 在同一事件中回读 `text/plain` 图层引用，成功后先保留素材引用，再调用同一 `remove`；无法确认时保留图层和上一份内部快照。`keys.ts` 让首次 Ctrl+X 触发原生事件，拦截编辑区自动连发，输入框仍按原生行为处理。

## Phase 3 基础标注合同

主智能体维护 model、store、keys、绘制与导出。B 在 src/canvas 处理手势，C 在 src/ui 实现面板，F 独立验证 tests/annotations.spec.ts，G 只读。src/annotation.ts 导出 makeAnnotation(style: Annotation, start: UV, end: UV, shift: boolean): Layer | null，UV 在此为项目像素。无效短拖返回 null。直线/箭头为中心原点、本地从左到右、rotation 表示方向，width 为长度，height 为命中高度；矩形/椭圆按包围盒。Shift 约束正方形、圆、45°。drawLayer(ctx,layer) 在图层局部中心绘制，预览须自行平移旋转。annotationStyle 为新绘制默认值，configureAnnotation 更新默认值，已有对象用 patch(id,{annotation:{...}}) 更新。描边 1..64，颜色 #rrggbb，fill 为 null 或颜色，仅矩形/椭圆使用。A 进入 setTool('annotate')，拖动一次 addAnnotation(layer) 自动选中并回 select。验收包含四种形状的实际拖动、编辑、取消、历史、缩放与 PNG 像素。禁止提交构建产物。

## Phase 3 自由画笔和荧光笔

在基础标注上扩展 Annotation.kind 为 pen / highlighter，使用 Layer.ink（局部中心线包围盒内的 0..1 点列，退化轴为 0.5）。主智能体实现 src/ink.ts 导出 isInk(kind: Annotation['kind']): boolean、makeInk(style: Annotation, points: readonly UV[]): Layer | null（输入为项目像素点，空则 null），drawInk(ctx: CanvasRenderingContext2D, points: readonly UV[], style: Annotation): void（绝对项目坐标，不含透明度，预览需设 ctx.globalAlpha），inkOpacity(kind: Annotation['kind']): number。主智能体负责状态、绘制、快捷键 B 自由画笔 / J 荧光笔，A 开启标注面板。configureAnnotation({kind}) 自动切换默认色和线宽，画笔 #ff453a 6px 100%，荧光笔 #ffda32 24px 40%。addAnnotation 连续绘制笔迹时保持 annotate，清空选择，Esc / V 退出后可单选编辑。每次按下至抬起一个独立图层和历史。图层名 自由画笔 1、荧光笔 1。已有笔迹复用属性颜色、线宽、位置、旋转、不透明度，宽高由包围盒控制，隐藏尺寸输入。B 仅 src/canvas，C 仅 src/ui，F 仅 tests/ink.spec.ts，G 只读审查。验收含圆点、连续、取消、逐笔撤销、自交透明度、变换导出、既有标注回归。

## Phase 3 数字序号标记

主智能体负责 model、store、快捷键 N、src/marker.ts 和共享绘制。Tool 'marker' 单击或拖动松手连续放置，Esc 取消当前手势，V 退出。src/marker.ts 导出 nextMarkerNumber(layers: readonly Layer[]): number（最大值加一，含隐藏锁定，到 9999 后用最小空缺，满时 0），markerTextColor(color: string): string 自动黑白对比，makeMarker(style: MarkerStyle, number: number, point: UV): Layer（项目像素），drawLayer 同现有。默认 diameter 64，范围 16..512，color #ff453a。placeMarker(point) 自动添加，保持工具并清空选择。手动修改编号 1..9999 及复制允许同号，不改其它层。图层名 序号 1 等。已有对象通过 patch(id,{marker:{number,color}})、patch(id,{width:diameter,height:diameter}) 编辑。B 仅 src/canvas 负责取消、预览、放置、保持圆形缩放，C 仅 src/ui，F 仅 tests/marker.spec.ts，G 只读。验收含连续、编辑、多位数、复制、历史、缩放和平移后 PNG 像素。

## Phase 3 取色器

主智能体负责 model、store、keys、src/sampler.ts 与导出。I 或 setTool('picker') 进入并保留选择，Esc/V 退出，同一图层可反复拾色。B 仅 src/canvas，C 仅 src/ui，F 仅 tests/picker.spec.ts，G 只读。B 调用 src/sampler.ts 的 createSampler() 返回 { read(project: Project, point: UV): PixelSample | null, dispose(): void }，point 为 Fabric 场景坐标，主线负责向下取整、越界返回 null、按项目引用缓存原尺寸合成。移动按帧合并 previewPixel(pixel)，移出、平移或取消清空悬停；松手时重新读取并 pickPixel(pixel)，不触发选择和变换。失败用 previewPixel(null,错误信息)。退出、销毁和项目变更释放缓存。C 显示实时 hoverPixel 和已取 picked，hex 为大写 #RRGGBB，alpha 为 0..255，展示真实透明度，点击透明像素可查看但不应用。applyPicked('selected') 应用 RGB 到单选可见未锁文字/标注线条/标记底色，'fill' 到矩形椭圆填充，保留原图层透明度，一步历史并退出。'annotation' 或 'marker' 改下一次绘制的默认颜色并进入对应工具，不写历史。工具按钮 取色器 (I)，已取颜色为只读 input aria-label 已取颜色，alpha 数值以 aria-label 已取 Alpha 的节点展示，按钮 应用到选中图层 / 应用到填充 / 用于标注 / 用于序号。验收含缩放平移、多层透明合成、PNG 像素、无辅助线、Esc、应用和历史。

## Phase 3 图片调整首批

单选可见未锁图片的 Layer.adjustments，brightness、contrast、saturation 为 -100..100 整数，默认 0。主线提供 src/adjustments.ts 的 neutral: Adjustments、normalizeAdjustments(input: Partial<Adjustments>): Adjustments。D 仅 src/privacy.ts 和 src/adjustedSource.test.ts，protectedSource 内先按顺序以 Canvas2D filter brightness(100+值%) contrast(...) saturate(...) 调整原图，再纯色遮挡及其它打码。缓存须区分原图、不可变调整和打码，不调整且无打码时返回原图。C 仅 src/ui，属性区显示三行 亮度、对比度、饱和度 数值框同名，滑杆名加“滑块”，按钮“重置调整”。数值/键盘用 setAdjustments(id,partial)，拖动用 previewAdjustments(id,partial) 实时更新，松手 finishAdjustments()，取消 finishAdjustments(true)，重置 resetAdjustments(id)。F 仅 tests/adjustments.spec.ts，G 只读。验收含原像素、透明度、历史、重置、裁剪与打码保护、PNG 与取色。

## Phase 3 图片调整第二批

Adjustments 增加 exposure（百分之一 EV，−200..200）、temperature（−100..100）和 monochrome（默认 false）。Layer.adjustments 允许缺省字段，由 normalizeAdjustments 补齐。状态、面板和渲染共用这些默认值。保护缓冲的滤镜顺序为曝光倍率 2^(EV)、亮度、对比度、饱和度、色温、黑白，随后处理打码。色温以页面内 SVG 矩阵调整 sRGB 通道，暖色最多衰减 25% 蓝色，冷色最多衰减 25% 红色。透明度保持原值。滤镜字符串进入现有缓存键，同一整数色温复用一个定义。

## Phase 3 图片调整第三批

sharpness 是 0..100 整数，blur 是 0..20 原图像素半径。二者为 0 时沿用原色彩路径。protectedSource 在原图分辨率完成颜色处理，预绘纯色遮挡，再锐化、模糊和完成局部打码。锐化使用四邻域卷积，保留 Alpha，在透明度突变处保留原像素。模糊使用延边缓冲，内侧透明边缘可柔化。预览、PNG、取色共用缓冲及缓存失效规则。

## Phase 3 图片装饰

ImageDecoration 记录局部图层像素值、背景类型和颜色。圆角作为裁剪后图片框上的额外裁切，原形状蒙版仍生效。外边距与阴影可以延伸到选择框外，轮廓随图层位置和旋转。描边在装饰外框内。drawDecoratedImage 将背景、图片及装饰合成到裁至目标设备边界的临时表面，再按图层透明度绘制一次。取色和 PNG 复用相同合成。透明局部不会显示框内阴影。

## Phase 3 自动拼图

CollageOptions 描述布局、名义尺寸、间距、留白、适配画板及统一装饰。src/core/collage.ts 按 Project 叠放顺序等比缩放，横排以旋转图框等高、竖排等宽，网格以最长边容纳，九宫格按完整 3×3 尺寸。实际放置用含装饰与阴影的可见包围。applyCollage 一次提交位置、尺寸、装饰和可选画板尺寸。素材、裁剪、蒙版、方向、打码和选择标识保留。

## Phase 4 基础项目文件

src/project/archive.ts 读写 .pixproj ZIP STORE。project.json 有单独容器版本与项目版本，素材以 assets/<内容 ID> 存放。只纳入当前文档引用的原始图片，同一内容只存一份。路径和条目长度、目录与本地头、CRC、实际素材标识、文档类型及解码预算均验证。预读素材以临时 Map 保存，全部成功后同步注册并换文档。

src/native/project.ts 封装浏览器文件选择和下载、Tauri 读写。Rust 对话框获取 .pixproj 位置，保存同目录临时文件后换入。覆盖当前项目沿用授权凭据。store 使用内存中的已保存快照引用判断未保存状态，重开清历史。项目包保存原图，PNG 导出仍使用处理后的像素。

## Phase 4 本地草稿

- `src/project/index.ts` 的 `captureProject` 抓取项目和引用素材文件，`pack.ts` 提供共用打包逻辑，`draft.worker.ts` 在后台编码完整项目。编码不依赖编辑器后续是否还持有这些素材。
- `src/project/autosave.ts` 去抖 1.5 秒、最长等 10 秒，串行调度，打包超时 60 秒。`draftStorage.ts` 存储版本、显示名、时间和项目 Blob，以 IndexedDB 事务完成为准。独占 Web Lock 的窗口才可读写清理；锁不可用时退回手动保存。
- `src/project/useRecovery.tsx` 连接 `RecoveryDialog` 与 `EditorShell` 状态栏，恢复时先完整验证再切换项目。`guardClose` 确认后及清理后均核对未保存项目引用，避免旧确认丢弃新编辑。

### §12.3 自动保存与文件授权

- `useRecovery` 保存当前文件名、令牌和写入资格，`localStorage` 仅记录 `off/draft/both`。`sync` 从 `draftProject()` 取快照，只有双写模式下与当前归档同版本且已获授权的 V2 或 V3 目标带令牌。恢复和切换模式不直接改写 V1 草稿。`createAutosave` 串行提交 IndexedDB，在事务完成后才允许将同一归档传给 `autosave_project`。成功回调按实际落盘的快照更新保存点。`pause` 等待已派发的文件写入，`resume` 重新读取最新文档和目标。
- `project.rs` 暂存最近一次打开的候选授权；前端完整解析后调用 `activate_project`。保存、另存、激活和自动写入共用互斥锁。`atomic_write.rs` 在同目录独占创建并同步临时文件；对已授权路径，换入前核对文件身份、长度和内容摘要，下一次核对以临时文件句柄及刚写的内容为基准。暂存失败时 `project_write_error` 也复查原件，确认变化才撤销授权，暂时不可读允许重试。另存到用户选择的路径按新授权写入，不用原目标版本作校验。图片保存复用临时文件和换入流程。系统替换前仍有短暂竞争窗口。
- `native/project.ts` 将 `PROJECT_CHANGED` 转为 `ProjectConflictError`。只对匹配的当前令牌撤销覆盖资格，先更新实时目标，再调用 `store.invalidateSavepoint()` 令保存基线为 `null`，使撤销和重做仍可生成草稿。手动保存等前次写入结束后读取实时目标。另存取消或失败保持冲突状态。
- 关闭前读取原草稿。删除或回填超时时重读，先比元数据，再按 1 MiB 分段比对 Blob。确认缺失才回填，无法确认时禁止未编辑的同一快照立即重写。`retryBackup` 保留至重试、主动丢弃或新草稿提交；重试优先用实际记录，空记录才沿用旧备份。窗口销毁失败时尝试恢复原始版本、时间和内容，回填也失败则提示立即手动保存。

## Phase 4 按范围导出

- `src/export/geometry.ts` 使用左上角起算的整数画板矩形，输入区域和输出预算在创建画布之前校验。`src/export/selection.ts` 只过滤实际 `selectedIds`，保留文档顺序，逐层与画板求交后合并外框。外框包含透明区域，不扫描图像 Alpha。图框与装饰的计算在 `src/core/bounds.ts` 与拼图共用。细线和箭头使用实际笔宽和轮廓。
- `drawProject` 在目标分辨率按矩阵直接绘制原始素材、裁剪、蒙版、滤镜、打码与标注。适配方式为拉伸、留边和居中裁切。留边的可绘区域与变换对齐到同一个整数像素矩形，奇数余量放在右侧或下侧。放大区域和放大整图共用插值采样规则。
- `src/main.tsx` 在任务开始捕获文档引用。导出期间阻止并行文件任务和原生关闭，对话框期间忽略外部文件拖入。`src-tauri/src/atomic_write.rs` 在目标目录独占创建临时文件，写入、同步并关闭后换入项目或图片。浏览器只报告已发起下载。

## Phase 4 编码、复制与失败恢复

- `src/export/formats.ts` 统一 MIME、扩展名和默认质量。`renderImage` 先校验预算，按目标像素离屏合成，JPEG 在裁切前铺满白色。`toBlob` 后校验类型、长度和上下文，拒绝静默降级到 PNG，最终释放画布。Rust 仅允许主窗口为指定格式提交字节，检查签名、基本结构及目标扩展名。
- `src/native/clipboard.ts` 在用户点击时提交持有 PNG Promise 的 `ClipboardItem`。合成完成后最多继续等待系统 30 秒，超时解除编辑互斥；系统写入真正结束前继续阻止新的图片复制和内部图层复制、剪切。`ExportDraft` 只含本次表单值。失败或原生取消后，文档与选中项未变时可重用。
- `listenDrop` 同步把读取函数交给 `load`，先确认对话框及任务互斥，再发起原生 stat/readFile。浏览器在拖放事件内保留文件引用。阶段 2A 起导入和内部粘贴与其他新增命令共用下述校验。
- `drawMarker` 在半透明缓冲丢失时清空缓存并抛 `MarkerBufferError`。Fabric 的 `Picture._render` 仅对该异常重试一次，失败时保持后续图层正常绘制，按帧显示和清除预览警告。离屏导出和取色将错误交回调用方。

## 2.0 阶段 2A · 新增图层与项目容量

- `store.append` 在结束输入或滑块会话之前检查整个候选文档。最初的 `prepareLayerAddition` 在 2B 并入 `checkProjectEdit`，以实际清单和 ZIP 目录计算去重后的保存大小。拒绝经 `onEditError` 通知界面，保留 Zustand 状态与重做栈。`add` 返回接受结果；导入选择最后一层或组，粘贴与复制在同一事务选中整批，连续绘制维持原工具。
- 文件选择、拖放和外部图片粘贴都在解码前检查层数、单图与总字节数。解码或项目校验失败整批放弃，`run` 的 `finally` 释放无引用素材。替换内部复制快照立即重算保留集合；剪切由删除提交触发回收。历史、当前文档与内部快照仍持有的原件继续保留。

## 2.0 阶段 2B · 既有图层编辑与可保存性

- `store.commit` 和 `preview` 在改变文档、结束输入或清空重做之前调用 `checkProjectEdit`。文字、调整、装饰预览共用检查。超限时不发布新状态；裁剪草稿、活动打码、取色、视口和工具按提交结果更新。剪切的 `prepareCut` 在删除校验通过后同步写入、回读引用并保留素材，写入失败则中止删除。
- `project/budget.ts` 用弱引用缓存不可变项目和图层的字节数。版本、画板、顺序、图层和素材 ID 均不变时，扫描图层引用，仅校验并序列化变化层，用整批 JSON 的 UTF-8 净增量同时更新清单和 STORE 包大小。其他情况由 `measureManifest` 完整测量文件、清单、局部头和目录。未来增加跨层引用时还须检查依赖关系。
- `prepareProject` 按待发布素材元数据计算编辑基线。仅当旧 V1 以规范数字重写将超限时，按原项目对象保留已验证 `project.json` 的独立副本。`captureProject` 将它带入手动保存与草稿 Worker，结构化克隆保留同一对象的身份。只在精确回到原快照时复用；所有修改仍按规范输出校验。
- `patchMany` 未提交时，`engine` 清辅助线并重建 Fabric 几何、选择和命中框。`TextPanel` 在原生 `beforeinput` 记录选区，拒绝后恢复内容、选区和滚动位置，后续输入仍并入原会话。

## 2.0 阶段 2C · V1 引用

- `core/references.ts` 按唯一有效载荷判别图片、文字、标注、序号，清单中的类型结构不变。`collectAssetIds` 按首次出现去重，包含隐藏和画外图层。`project/manifest.ts` 供打开和复用紧凑清单共用，按 ID 各消费一次。`pack.ts` 在读取原图前核对快照引用和 ZIP 预算；紧凑分支按打开时的 File 构造规则比较元数据，保留原清单字节。进入异步读取前固定文件列表和清单，按导入时相同的 SHA-256 规则核对每份原图，手动保存和草稿 Worker 共用。
- `layerContent` 为 `drawLayer`、属性面板和列表提供统一判别。层与组在 `selectionUnitKey` 中分别加前缀。`blockedGroupIds` 汇总含隐藏或锁定成员的组，画布、全选和删除回选按整组过滤。`engine.choose` 按 Fabric 对应的鼠标或触摸命中范围处理组内文字控制柄。修饰键命中具体图层时切换选择；拖动已选对象或多选框内的间隙时，先把含不可互动项的混选收窄到实际画布选择。列表手柄在 Esc、失焦、项目或选择变化时取消。
- `core/copyLayers.ts` 预留源和目标中的层、组、区域 ID。逐图层深拷贝，旧组只映射一次，每张图片上的区域独立分配新 ID，素材 ID 保留。每轴默认偏移 24；有一层越过坐标上限时整批在该轴保持原位。剪切按删除结果、同尺寸空板的粘贴结果、纯文本写入回读的顺序校验，通过后才提交。粘贴可读自定义或文本引用，仍要校验目标项目。
- `store.onAssetReferencesChanged` 同时跟踪项目、最早的历史条目及重做分支。实时输入与滑块预览只改参数，结算时即使项目引用不变，也会在丢弃分支或淘汰旧历史时触发回收。`main.tsx` 合并内部剪贴板保留集。导入在首张解码前用 `prepareForDecode` 结算编辑并回收，避免拖放先于失焦时误占像素额度。

## 2.0 阶段 2D · 版本迁移与失败隔离（V1/V2 历史约定，V3 扩展见 3C、3E）

- `parseManifest` 接受 `(formatVersion, project.version)` 为 `(1,1)` 或 `(2,2)`。`migrateProject` 校验源文档，保留旧层负载、顺序、组和标识，迁移后再校验。新建文档和 `prepareProject` 的结果为 V2。文档仍只有图片、文字、标注、序号四类，打码仍附着在图片上。
- `prepareProject` 是打开与恢复的共同入口。在解码前以暂存文件的元数据核算规范 V2 清单与 ZIP 大小，超限只允许上述 V1 例外。`pack.ts` 复查原始清单版本和内容；规范输出可用时始终写 V2。草稿记录版本独立，IndexedDB 仍用库版本 1 和原键；`autosave` 写 V2，恢复及关闭失败回滚保留原记录版本和 Blob。
- 打开项目不主动结算输入，只有用户操作造成的失焦仍按原规则处理。文件任务中订阅到的引用变更记入 `collectionPending`。打开前先处理已裁掉的历史引用，文件任务结束时即使发生错误也处理待回收素材。导入可在提交前发布部分素材，显式标记需要清理。验证失败的项目只释放本次暂存资源。

## 阶段 6 图片导出

顶栏三格式共用 ExportDialog。RegionPreview 仅在区域模式且隐藏打码检查通过后挂载，以最长边 1200 像素为限调用 drawProject。画板引用不变时仅移动选框。regionGesture 从按下时的画板坐标计算整数位移。TopBar 按 documentEpoch 隔离成功选区，重试表单另存，不进入项目或历史。

LayerMenu 经 Actions.exportLayers 进入 main 的互斥文件任务。layerPngs 先过滤画板内可见层并检查整批打码，再按需调用 renderImage。单窗口沿用父变换和裁剪，移除其余窗口与背景。每次只渲染、传输、写入一张。Windows 通过 begin_layer_export 选择本地目录，Rust 持有目录句柄并限制批次数量，write_layer_png 仅接收凭据、名称和 PNG。完成、失败清理、刷新和销窗都会释放授权。浏览器用目录选择器和同源 Web Lock 串行写入，无法阻止外部进程同时修改目录。

## 阶段 8 · 字体与编辑预览

- `src/fontCatalog.json` 只存元数据。构建校验 `public/fonts` 的原版字库及授权。内置字体使用独立 FontFace 别名，首次预览、项目载入与导出按需等待同一加载任务，失败后可重试。收藏按字体存于本机。项目只记录字体名与可选百位字重，旧文档继续按 bold 推断 400/700。
- `src/assets/proxy.ts` 为大幅普通图按原图实例共享降采样位图，队列串行，按可见副本最大投影和设备内存提示分配共 400 万至 2400 万像素，JS 堆压力高时收缩预算，优先淘汰离屏缓存。释放原图时一并关闭位图，过期异步结果立即关闭。只有编辑画布传入重绘回调。取色、裁剪、打码、滤镜、离屏输出都不请求代理。
- 批量操作沿用 run 互斥。取消时等待当前异步边界，导入不提交中间结果，导出回报实际写入数并撤销未用完的原生目录授权。

## 阶段 7A · 轮廓拼贴

`contourPoints` 按弧长在爱心两侧分配照片，保留凹点和尖点。星形按边分配，保留五个外角和五个内角。点位按最小两两切比雪夫距离归一化，最多 100 张时最多检查 4950 对。预览和布局共用坐标。实际排版时，步长取最大可见外框边长加间距，各图按可见外框中心对齐，然后按整体外接框加留白。旋转、阴影、裁剪、打码与图层身份保留。图片长边先按旋转后的轴对齐框缩放，不含装饰。

继续由 `applyCollage` 以单次事务提交普通图层位置和尺寸，项目格式不变。这条路径限于最多 100 张可编辑图片。后续 §9.2 大量照片匹配需要独立的分块生成与离屏输出。

## 阶段 7B · 字符与自定义轮廓

`core/glyph.ts` 用折线描述 36 个单线字符。`core/contour.ts` 按坐标合并交点，优先细分最长的间隔，保持拐点并避免笔画间增加连线。自定义轮廓按点击顺序闭合，拒绝自交、重叠和退化多边形。字符与顶点仅存在于 CollageOptions 和当前面板，应用后沿用原有图层事务与存档格式。

## 7C 照片马赛克

PhotoMosaic 在独立对话框持有临时文件，关闭释放预览。mosaic/match 按行贪心匹配，mosaic/render 逐张解码，按来源分组，每 256 格让出主线程。预览和导出共用布局，目标图只提供颜色与透明度。最多 500 张、128 × 128 格，照片合计最多 512 MiB，桌面端读取前核对文件大小，读完复核实际字节。该检查通过 pickImages 可选回调启用，主编辑器不受影响。不新增 Fabric 对象或项目数据。

大图通过 needsTiledPng 切换到共享 PNG 编码器。只缓存匹配结果实际用到的照片，按格子大小、来源数量和预览预算计算裁剪分辨率。扫描条带使用同一组全局整数网格边界，平移目标形状和透明通道，每块只绘制相交的格子。成功、失败和取消均释放照片缓冲，结果 Blob 仍需存储。预览最长边 768 px，极窄图至少为每行和每列保留一像素，输出有效性按实际尺寸检查。

## 2027-01-01 素材解码

图片头与解码后的尺寸均验证为正安全整数。普通导入、项目暂存及预览不累计原图像素，撤销历史和旧项目不再占用新素材的像素额度。仍按引用回收原图，实际承载量取决于设备内存。


## 2027-01-01 大项目与大画布

- 编辑与输出分开校验。画板本身无需同尺寸位图。普通大图预览每帧合并需求，串行生成，放大或有隐私遮挡等效果时用原路径。取色器在小画板复用合成结果，大画板以平移后的画板矩阵合成 64 × 64 区块。
- PNG 超出两倍预览预算或单边超过 16384 时，按整幅矩阵平移分块，使用最多 4096 × 512 的输出缓冲和约 4 MiB 的扫描行暂存。超宽单行分段写入。单个 deflate 流经分块 CRC 输出，保留 RGBA。主导出入口可取消，JPEG 和 WebP 仍需整面。原图、效果缓冲、压缩结果与原生 IPC 不在此预算内。
- .pixproj 仍为 STORE ZIP32，前后端以 0xfffffffe 字节为格式边界，最多 0xfffe 条目。项目按快照逐文件验证内容并写入同一输出缓冲。读入时验证目录、路径、CRC、素材 ID 和引用。撤销和草稿共享文档合同，真实上限仍受连续缓冲、可用磁盘与 WebView2 限制。

## 阶段 8A · 分块可见性与显示缩放

- 在导出选区、遮挡检查和字体加载完成后，分块 PNG 为无装饰且无蒙版的图片预计算输出坐标下的旋转外接矩形，包含区域偏移、留边、非等比缩放和两像素余量。每块按原层序筛选相交项。心形曲线可能超出外框。蒙版、装饰阴影、预设、文字和标注不参与此剔除。
- Fabric 的上下画布按显示器像素比更新缓冲。仅当工作区 CSS 尺寸改变时才同步视口大小。监听当前分辨率媒体查询，在焦点恢复和画布按下前复核，卸载时解绑。导出和文档不依赖显示缩放。
