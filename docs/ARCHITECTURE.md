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
