# Pixel Studio 2.0 · 2026-12-28 · 1A 复验中

[速读](QUICK_READ.md) · [报告 22](速读报告/2026-12-28-22-提示修复续接.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md) · [实施计划](docs/PHASE1.md)

## A. 总目标与验收
首审已完成，进入[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md)阶段 1。首项 1A：指针进入延迟提示、离开即收、快速移动不闪、不挡实际点击，键盘和菜单仍可用。须先复现旧行为，再用 Edge 回归、构建和独立审查验收。

## B. 已完成工作
`main@f0119cb` 首审之后已有未提交 1A：`src/ui/index.tsx` 调整 Provider，`editor.css` 只让提示及其定位层穿透，`tests/tooltip.spec.ts` 已有 3 项。原 PDF 未跟踪，勿纳入。无需重写测试或重做首审。

## C. 验证结果
已核对 `.tools/v2-tooltip-old` 的两个失败：真实命中为 false、邻项提前显示；当前 `pnpm.cmd e2e tests/tooltip.spec.ts --reporter=list --output=.tools/v2-1a-integration` 3/3。全量、构建与 F/G 独立复核尚待汇总。首审基线见 [TESTING](docs/TESTING.md)。

## D. 未完成事项与下一步
1. 汇总 `.tools/v2-1a-full` 及独立测试和审查，解决残留问题、验收提交 1A。
2. 1B 精简左栏和图层按钮，1C 保持图片属性标签，按实施计划补先失败的回归。

## E. 关键约束与排雷
遵守方案 §15–17。OpenCode / Pirten，客户端请求路径未公开；勿主动压缩、切换模型、推送、发布或暂存原 PDF。复用已核实的 1420 Vite。`Project` 是唯一文档，当前打码随图，项目及草稿含原图，选中导出排除未选遮挡。10,001 层会无法保存，先撤销；新模型前须处理。旧工作树和用户剪贴板不得改动。每次改本单同步双入口、检查点、路线、进度和当日新报告。
