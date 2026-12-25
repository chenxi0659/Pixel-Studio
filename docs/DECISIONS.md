# 技术决策

- 编辑是一条单向数据流。Zustand 的 project 保存独立版本化模型，Fabric 适配器仅缓存临时交互，结束时提交一个命令。取消拖动先结束临时变换并从文档恢复。导出只接收项目快照，避免视口、设备比例或控制点污染输出。
- 80 步不可变历史共享未变化的图层，记录批量操作前后的选中项。删除素材仍可撤销，分支被截断、记录淘汰或重置后才回收不可达 URL。跨画板尺寸撤销自动适应，其他撤销保留当前视口。
- SHA-256 内容标识复用解码图像。image-size 预检头部，浏览器原生解码后复核。未缩放素材导入时将左上角对齐整数像素以保留奇数尺寸图像的颜色，后续允许亚像素编辑。超画板素材首次等比缩小，原件不变。
- Fabric 的矩阵工具同时服务视口测试与离屏绘制。PNG 使用独立的内存画布和异步编码，完成后清空缓冲。暂不引入自研解码或 GPU 管线。pnpm 显式禁用仅供 Node 环境使用的可选 canvas 安装脚本。
- React 界面沿用 shadcn/ui 的 Radix、Slot、CVA 组合方式，组件在 src/ui/primitives.tsx 本地维护，未拉取整套模板。主题以 CSS 变量与 localStorage 管理。中文文案目前集中在组件和服务中，后续提取语言包。
- 桌面使用系统标题栏、文件选择器和 WebView2。关闭文件夹自动授权，仅对实际拖入的受支持图片添加读路径。前端没有通用写文件权限。Rust save_png 检验 PNG 签名，再由用户指定保存路径。开发环境缺少 MSVC，改用项目内 GNU 工具链，不调整系统 PATH。
- 首次交付优先验证 Windows 可执行文件。项目容器、安装包和签名分别留到 Phase 4、5。

## Phase 2 决策（已验收）

- 裁剪保存相对原图、未翻转方向的归一化 Crop，不重采样源像素；重复裁剪仍以原图为基准。cropDraft 是独立草稿，仅在应用时生成一次历史；fullFrame 负责反推旋转、翻转、非等比缩放后的完整图框。
- 蒙版与内部缩放/平移在 drawLayer 内统一处理，预览与导出共用同一条绘制路径；蒙版旋转与内部变换分开存储，避免改变裁剪或原图坐标。
- 组合使用扁平 groupId，不做嵌套树。缩放、显隐、锁定与删除以整组为单位；混合显隐状态禁止组合，避免组合把隐藏内容显示出来。锁定层只允许修改名称、显隐和锁定本身；隐藏层不参与全选、组合和删除。
- 多选顺序与选中项随历史事务恢复；对齐以旋转后的外框为准；单选对齐画板，多选对齐所选对象；等间距至少三个对象。拖拽排序在 pointerup 时提交并可与 Ctrl+Z 回滚。
- 吸附阈值按屏幕像素折算为项目像素（5 / zoom），Alt 临时关闭，参考线只绘制不写入文档；吸附和移动同时提交。
- 内部剪贴板保存图层快照并引用未复制的原图；粘贴重映射 id 与 groupId 并保留堆叠及裁剪。只有内部剪贴板没有可粘贴图片时才读取系统图片。锁定层不剪切，写入失败时不删除。
- 快捷键必须在导入刚完成时立即生效：过去 actions.busy 随 React 渲染闭包捕获旧值。现在 busyRef 存实时忙碌标签，actions.busy 改为 getter；保留 running ref 防止并发任务。回归测试在 .operation 移除的 MutationObserver 回调内同步按键，确保修复前可复现、修复后通过。
- 本阶段独立测试新增 tests/phase2-independent.spec.ts，只用合成 ClipboardEvent 与 DataTransfer，不触碰本机用户剪贴板；浏览器交互、原生验证与 1× PNG 仍是本阶段验收边界，高分辨率导出与项目保存在 Phase 4。
- busy 期间编辑器 shell 整体 inert，并在 shell 内控件上不逐一重复判断；导入、导出等待窗口内指针与焦点不能触发撤销、删除或字段修改，键盘快捷键仍读取实时 busyRef。Radix 菜单 portal 不在 inert 子树内，TopBar 的四个编辑菜单项与帮助项仍显式按 busy 禁用，并加 portal+drop e2e（修 review F2 及 task-3 残留）。
- Ctrl+Alt 仅在“单选、带蒙版且命中自身”时才开始内移手势并消费 pointerdown；无蒙版或未命中时事件继续到 engine 的 Ctrl/Shift 选择切换，避免吞掉普通多选点击（修 review F1）。

## Phase 3 单图打码（2026-12-25）

区域使用未翻转的原图归一化坐标，避免缩放、裁剪和蒙版改变打码位置。先覆盖纯色区域，再依次运行视觉滤镜，最后补绘纯色，防止相邻滤镜采样已遮住的内容。滤镜在选区内用 copy 替换含透明度的像素，模糊前延展三倍半径的边缘，避免透明图轮廓残留和不透明图边缘变淡。派生画布按区域列表引用复用，按 12 项或 4800 万像素预算逐出旧项。单张大图仍需完整原图分辨率缓冲。

## Phase 3 文字图层（2026-12-25）

- 在现有 Layer 上增加可选 text: TextData（assetId 改为可选），不引入第二套图层模型；文字沿用 project 历史、选择、组合与导出。current() 不返回文字层，所以裁剪、打码与素材回收自然不处理文字。
- 文本是统一段落样式，不做富文本区间；content 按 \n 分行。字体只列离线系统字体：Microsoft YaHei、SimSun、KaiTi、DengXian、Arial、Georgia。normalizeText 自愈旧/部分数据和越界值；任何文本变化都 textLayout 重算图层框。
- 图层框由 TextMetrics 的实际 ink 包围盒、textPadding=max(8,fontSize/6) 与描边外扩得到，避免紧行距、斜体、粗描边被矩形 clip 裁切；textPadding 随字号使自由缩放可保持比例。阴影允许超出图层框，不硬裁，也不扩充命中框（已知限制）；预览与导出共用 drawTextBody。
- Canvas2D shadow 不随 CTM 缩放，故 drawTextBody 从 getTransform() 取两轴缩放：shadow offset 按轴缩放，blur 取 sqrt(x*y) 几何平均。这样 fit/75%/100% 预览与 1× 导出一致，并通过三档 e2e；非均匀 CTM 的 blur 仅为近似。
- 一个 textarea 聚焦编辑会话（begin→update×N→end/blur）合并为一步撤销，快照只存在 tab 私有 textSession，不发到 project；会话中样式 setText 会先 settle 再独立 commit。textFocus 是一次性聚焦信号（带 seq、consume 后清空），非文档/历史状态；undo/redo、选择变化等会 settle 会话。
- 组内双击编辑不完全解组：requestTextEdit 只把 selection 缩为单成员，保留 groupId；TextPanel 据此显示。结构命令用 src/core/selection.ts::expandGroupSelection 扩成整组（方向键、复制/剪切、selected() 的删除/复制/排序/对齐/解组、LayerPanel 上下移的边界判断与拖拽落点排除）。canvas 左键按下若组未整组选中，先 state.select 恢复整组再让 Fabric 开始变换。ungroup 允许清单成员残留组，防止孤儿组。组内 inline 单成员状态下，TextPanel 的位置、旋转、不透明度按对象级属性只改该成员；其余结构命令与画布拖动按整组生效。TextPanel 顶部显示组内编辑提示，避免把对象级字段误解为整组修改。
- 文字角点缩放按 scale 偏离 1 更大的轴换算 fontSize，再 normalizeText/textLayout 重建框，不拉伸字形；与 x/y/rotation 一同在 object:modified 一次 patch。Shift 等比与普通缩放共用路径。
- 背景/描边/阴影颜色控件在对应开关关闭时 disabled（默认 #000000 只在勾选后生效），避免改色静默开启功能并多一步撤销。锁定文字只显示锁定提示；文字缩略图暂用 Type 图标而非内容预览，留待后续。T 与工具栏入口 addText；textarea 聚焦时全局快捷键让位原生输入。
- 已接受限制（review task-9）：拖拽缩放过程中阴影随临时 CTM 放大，松手锁定 fontSize 后回到固定 shadow 数值并略回缩；导出始终使用最终参数。textPadding 随字号增大，阴影不扩充命中框。
- CI 验收不把单一 GPU 后端的阴影纯色像素数当不变量：Windows Actions runner 无 GPU，Edge 软件栅格把柔和阴影的 RGB 分散到相邻通道。文字测试改用 near8 容差阴影计数、启用阴影前无阴影基线与阴影质心右下/右边界扩展断言，保留 opaque/empty/partial 的 strict parity 与逐通道 ≤2 容差。

## Phase 3 基础标注（2026-12-25）

每个标注都是独立图层。手势预览留在 Fabric 的 after:render，只有松手时创建一次文档事务。直线和箭头按项目像素保持线宽，长度与方向独立。高度是随线宽与箭头尺寸计算的命中范围，不能直接编辑。单选时只开放两端的长度手柄和旋转手柄，避免角点缩放后高度重算引起端点漂移。矩形和椭圆采用外框向内描边，填充色与描边分别绘制，选中按整个包围盒判定。

## 自由画笔与荧光笔

沿用标注的样式和图层事务。笔迹属于画板，坐标与图片 UV 打码互不关联。点列在中心线包围盒内归一化，退化轴固定 0.5，图层外框包含笔尖直径。改线宽时增减外框以保持端点。松手后用不可变点列作 WeakMap 键缓存派生 Path2D。一次 stroke 绘制整条折线，端点和连接处为圆形。荧光笔借助图层 opacity 实现同笔自交不加深、跨笔正常叠加。实时预览按帧绘制，长笔迹成本随采样数量增长。
