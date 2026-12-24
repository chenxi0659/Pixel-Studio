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
