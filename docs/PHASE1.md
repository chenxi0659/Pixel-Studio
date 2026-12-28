# Pixel Studio 2.0 · 阶段 1 实施计划

2026-12-28 · [需求矩阵](UPGRADE_MATRIX.md) · [路线](ROADMAP.md) · [验证记录](TESTING.md)

目标是先修复现有操作中的误触、重复入口、状态丢失和创建时机。沿用 `Project` V1、Zustand 历史、Fabric 适配器、原图与离屏绘制；本阶段不引入新持久化对象、素材或原生权限。编号为实施顺序，可逐项提交和回退。

|节点 / 状态|实施范围|可复验的完成条件与自动化|
|---|---|---|
|1A §3.2 提示遮挡 · 已验收|`ui/index.tsx` 接入 `primitives.tsx::HintProvider`，单个 350 ms 计时器，`editor.css` 只让提示及其定位层穿透。|`f9660a7`，`tests/tooltip.spec.ts` 5 项覆盖遮挡、相邻延迟、快速移动、键鼠交替、Esc、按住及菜单。|
|1B §3.1/6.1 精简入口 · 专项通过|`navigation.tsx::Rail` 移除重复导入；`LayerPanel.tsx` 删除移至标题、去掉重复文字入口；`editor.css` 将底栏 `last-child` 危险色改为删除专属。|`c5c12d5`，`editor.spec.ts` 9 项含顶部、Ctrl+I、拖放导入；删除位置、空选、锁定混选、忙碌和裁剪保护；危险色、删除撤销。|
|1C §3.3 临时工具返回 · 已验收|`EditorShell` 持有当前图片 ID 与 `ImageTab`，`Inspector`/`LayerProperties` 使用受控标签；状态不进入项目、自动保存或历史。|`tests/project.spec.ts` 14 项覆盖调整/装饰/蒙版返回、折叠下三类工具、换图、同 ID 重开、不同项目、撤销/重做及未选中行拖排；Edge 全量 176/176，桌面冒烟通过。|
|1D §5.1 文字落点 · 联调中|`model.Tool` 增加瞬时文字模式，T 和左栏只切模式；`canvas` 在平移之后、普通选择之前捕获有效点击，用 `toProject` 定位；复用 `createTextLayer`、`textFocus`、`TextProperties`。|`text.test.ts` 与 `phase3-text`、`phase3-regressions`、`project` 等旧测试同步迁移，保留原输入、像素和重开断言。反复点工具、Esc、空格平移及取消不建层；缩放/平移/分数 DPR 单击只建一次，自动聚焦，折叠时也能输入，创建与输入各一步。|
|1E §3.1 统一绘制 · 待做|`Rail` 保留绘制主入口，右侧让 `AnnotationPanel` 与 `MarkerPanel` 共享七类切换。保留 A/B/J/N、序号递增、形状单次和笔迹连续行为。|`annotations`、`ink`、`marker`、`picker` Edge 逐一验证鼠标/快捷键、Esc 取消、已有层属性、撤销和实际输出；920×620 可操作。|
|1F §6.2 删除后的选择 · 待做|`core/selection.ts` 计算候选，`store.remove` 与删除一次提交；按删除前实际层级最高的被删成员向下扫描，跳过已删和锁定层，候选扩组，无则清空。|`transactions.test.ts`、`phase2-independent`、`phase3-regressions`、剪贴板测试覆盖逆序非连续多选、无下层、锁定混选、组内文字、剪切成败、撤销重做及保存点；删除非选中层保留原选择。|

**边界待定**：1F 建议自动选择排除隐藏层，与画布和 Ctrl+A 保持一致，保留列表主动选择。现有 `remove` 允许显式删除隐藏层，旧决策文档已更正。取色时 Delete 被拦截，菜单和剪切需单独核对策略。打码“完成”与模式退出、关联编辑一并在阶段 2 处理，避免提前去掉唯一可见出口。§12 没有单列阶段，建议在阶段 2 处理单实例及项目保存策略，阶段 3 将启动页接入可用的快速拼图，阶段 8 做恢复和安装专项复验。

**验收流程**：先补能在旧版失败的回归，再做限定文件改动；独立测试、只读复审，主线复验、更新矩阵及 `TESTING`。保持离线与最小权限；禁止对用户剪贴板和项目做破坏性验证。各节点同步 `HANDOFF.md`、`QUICK_READ.md`、当日报告、检查点、进度和路线。阶段收口跑类型、Lint、Vitest、Edge 全量、前端构建、Rust 与 Tauri 构建；桌面交互另验，未测项单列。
