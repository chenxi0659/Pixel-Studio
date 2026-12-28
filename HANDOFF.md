# Pixel Studio 2.0 · 2026-12-28 · 1A 验收，1B 旧版已复现

[速读](QUICK_READ.md) · [报告 24](速读报告/2026-12-28-24-提示验收与入口复现.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1。1A 提示已验收。1B 要清理重复入口、删除移到图层顶部，保留导入方式、锁定与忙时保护、撤销。

## B. 已完成工作
`main@f9660a7` 已提交 1A。`editor.css` 只让提示及定位层穿透，`index.tsx` 接入 `primitives.tsx::HintProvider`。F/G 实测鼠标等待时 Tab 会被旧提示覆盖，主线增加可取消的 350 ms 计时器、分离已显示与待显示目标。G 复审后补短扫保留焦点提示和 Esc 同按钮内不重开。F 另在 `tests/editor.spec.ts` 准备 1B 回归，尚未提交。

## C. 验证结果
1A 的类型、Lint、单测 200、Edge 163（含提示 5）、前端和 `pnpm.cmd tauri build --no-bundle` 完整通过；Rust fmt、11 项通过。F 独立复验通过。1B 增加的 4 条旧版实跑 2 失败 2 通过，见 `.tools/f-1b-red/` 与 [TESTING](docs/TESTING.md)。

## D. 未完成事项与下一步
1. 直接实施 1B，改 Rail、LayerPanel 与 CSS，跑 `tests/editor.spec.ts` 9 项及提示专项。旧行为证据已齐。
2. 1C 从临时工具返回时保留图片属性标签，注意折叠、换图和重新打开项目。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。复用已核实的 1420 Vite。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。旧工作树和用户剪贴板不得改动。每次改本单同步双入口、检查点、路线、进度和当日新报告。
