# Pixel Studio 2.0 · 2026-12-29 · 3A 窗口几何开工

[速读](QUICK_READ.md) · [报告 80](速读报告/2026-12-29-80-预设窗口几何开工.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收
阶段 3 预设蒙版。3A 先用双图样例验证独立窗口、无穿越、整体等比、拆分坐标，保留现有拼图、单图蒙版、组合和 V1/V2 行为。

## B. 已完成改动
`main` 桌面 `5e3c27f`，§12.3 收尾 `9dddecf`，未推送。3A 已定义 `src/model.ts` 的 `PresetDraft` 等纯类型，尚未接入 `Project`。B 独占 `src/core/presetFrames.ts`，F 独占 `tests/preset-frames.test.ts`，两文件在途；主线负责装配、变换、拆分、其余测试与文档。

## C. 实测结果
前次 Vitest 435、类型、Lint、构建、Rust fmt/24、Python 模拟 15、Edge 307、Tauri、双写和恢复通过。本次同一 EXE `smoke-windows.mjs`、无选项 `smoke-export-windows.mjs` 通过，含 4K 编辑与六份图片落盘解码。前后 SHA-256 `8E1E5438…EB662B6C`，命令及完整值见[测试](docs/TESTING.md)。

## D. 下一步
1. 先核对 B/F 在途文件，再完成 `src/core/preset.ts` 和测试，沿用[3A 实施边界](docs/PHASE3.md)。`validateSlots`、`frameBounds`、`dragFrame` 输入父局部边界。
2. 对照 `src/render.ts`、`canvas/privacy.ts` 验证拆分前后同一原图点的项目坐标，不能只用 `fullFrame`。3A 尚未实测，此节点不改存档或加界面。

## E. 约束与排雷
不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。不碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。每节点同步交接、速读、递增报告、检查点、路线和进度。
