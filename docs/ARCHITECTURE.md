# Pixel Studio 架构
React 组件读取 src/core/store.ts 的 useEditor（Zustand create<Editor>），公共合同见 src/model.ts。project 是唯一可序列化事实源，layers 从底至顶。不可变文档共享未改动图层，最多 80 步，选中项随事务恢复，素材独立于历史。高频变换由 Fabric 缓存，结束一次 patch。视口与选择不单独进入历史。

|模块|接口与归属|
|---|---|
|src/ui|C，EditorShell 接受 Actions & {children:ReactNode}，children 是填满中央区的画布|
|src/canvas|B，Workspace 无 props，订阅 store，负责交互、视口与坐标及测试|
|src/native 与 src-tauri|E，pickImages():Promise<File[]>，savePng(blob:Blob):Promise<boolean>，listenDrop(onFiles:(files:File[])=>void,onError:(e:unknown)=>void):Promise<()=>void>。浏览器与 Tauri 两套实现|
|src/assets、src/export、src/core、入口与配置|主维护。src/assets/index.ts 的 getAsset(id:string):Asset，同步取得已解码原图。离屏按画板裁切|
|tests|独立验收|

 client 坐标减容器左上角得到 CSS 视口坐标，视口 = 项目 × zoom + (view.x, view.y)。DPR 只用于显示缓冲。原图先减半尺寸，再按图层宽高比例缩放到中心局部坐标，按 rotation 顺时针旋转后平移至 (x,y)。1× PNG 直接使用项目坐标，画板左上角固定 (0,0)。初始 1920×1080，透明，尺寸 1..8192 且不超过 33554432 像素。适应窗口与手动缩放由 store.zoomTo 基于中央容器尺寸计算。

验收覆盖 4K 三档缩放像素一致、透明非标画板、画外裁切、文件拖放、属性同步与拖动撤回，详见 PRODUCT 第 14 节。

## 原生与测试边界

src/native 另提供 guardClose(isDirty)，在 Tauri 关闭请求中判断未保存状态。浏览器关闭通过 beforeunload 提示。src-tauri/src/main.rs 的 save_png 接收二进制请求，保存目标由系统对话框决定。没有开放 shell、通用写入或全盘静态路径权限。tests/renderer.ts 将渲染器与素材模块通过同一模块图加载，避免开发服务器热更新生成两份缓存。

## Phase 2 公共约定

主智能体维护 src/model.ts、src/core、src/render.ts、src/export、入口和全局配置。B 管 src/canvas，C 管 src/ui，E 管 src/native 下剪贴板模块，F 独立 tests，G 只读。每个模块在独立分支或专属文件内工作。验收包括真实交互、旋转非等比裁剪、蒙版像素、批量撤销、锁定与组合、剪贴板和原有回归。

- selectedIds 按选择顺序，selectedId 为最后一个。selectMany 自动扩展组，toggle 切换整组，空集合取消。锁定或隐藏层可从面板选中，但不参与画布交互。组合用同一 groupId 扁平表示。remove、duplicate、reorder 对已选中的 id 批量生效。patch 单层，patchMany 按 id 一次性提交。align 取旋转后外框，单选对齐画板。snap 默认开启，Alt 暂停。
- src/render.ts 提供 drawLayer(ctx:CanvasRenderingContext2D,layer:Layer,image:HTMLImageElement)，在以图层中心为原点、宽高为 layer.width/height 的局部坐标中绘图。调用者负责外部位置、旋转、透明度。Fabric 若用旧对象尺寸需按对象尺寸传参。flipX/Y 只翻转图像内容。maskAngle 为角度，innerZoom 为倍率，innerX/Y 为相对图框宽高的平移比例（0.1 即向右或下偏移 10%），均在局部坐标。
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

## Phase 3 首批 · 单图打码

公共模型见 src/model.ts。仅对单选、可见、未锁图片开启 privacy 状态，独立于 tool（进入时 select）。区域附着原图，坐标归一化 0..1，未翻转。矩形用 Crop，笔迹用 points，brushSize 为原图像素直径 2..300，strength 为模糊半径或马赛克格宽 2..80 原图像素，color 为 #rrggbb。默认 solid、rect、#111111、16、40。activeId 非空时 configurePrivacy 调整已有区域，每次确认一步历史；选 null 或切换 kind 开始新区域。画完自动选中新区域，继续画则追加。删除、撤销、重做可用。Esc 退出，R 开启，Delete 删除选中区域。

主智能体维护模型、store、渲染、快捷键、集成。B 只写 src/canvas，手势拦截、反馈、选区指示及坐标测试。C 只写 src/ui，打码入口、模式面板、参数、区域管理与说明。F 单独编写 tests/privacy.spec.ts。G 只读。主入口渲染用 src/privacy.ts 的 protectedSource(layer:Layer,image:HTMLImageElement):HTMLImageElement|HTMLCanvasElement。裁剪预览也必须调用该接口。缩略图不得泄露原图（有打码时用图标代替）。保护只作用于当前图层，模糊/像素化不可当成安全遮挡，项目保留原图。验收需验证图层锁定、逆变换、一次手势一步历史、真实 PNG 像素和原回归。
