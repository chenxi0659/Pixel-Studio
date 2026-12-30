# Pixel Studio 2.0 · 2026-12-30 · 3G 启动专项通过，正在集成

[速读](QUICK_READ.md) · [报告 27](速读报告/2026-12-30-27-接回启动页与十二项实测.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

§7.6–7.9 已通过。接 3G（§12.1）：无草稿或未选择恢复时显示启动选择；明确恢复则进入恢复的项目。提供快速拼图、自由画布、新建、打开、最近项目，不自动打开上次文件。

## B. 已完成改动

`main` `c9f0747` 领先 16，未推送。接手时已有 **43 份修改、6 个新文件**，均未提交：`src/main.tsx`、store、native、PresetChooser、Rust、5 个桌面脚本、29 份旧测试已改。新增 `src-tauri/src/project/recent.rs`、`src/ui/StartScreen.tsx`、`src/ui/start.css`、`tests/enterEditor.ts`、`tests/startup{,-create}.spec.ts`。已接线，无需再建页面、写第一版测试或迁移入口。当前仅提交接回记录。

## C. 实测结果

`pnpm.cmd typecheck` 首次宿主中断，单独重试通过，Lint 通过。`.tools/3g-handoff-27` 启动两套 Edge 12/12，含窄窗自定义新建、恢复分流、模拟 IPC、导入取消/损坏和预设撤销重做。旧 `3g-before-create` 缺启动页的失败已解决。3F 已验收，3G 全量、构建和桌面待验。

## D. 下一步

收 G 入口与草稿、E Rust 复核及原生测试、F 迁移复核及 Python 结果。主线检查格式与完整性、处理问题、分模块提交；补启动前拖放/粘贴隔离。代码稳定后从新提交生成独立 `3g-` 清单，按 ID 逐批核对，跑单测、构建及隔离 `scripts/smoke-export-windows.mjs … --recent`。按报告更新实测，勿拿 3F 结果抵 3G。

## E. 约束与排雷

不重跑 3F 清单、双构建或旧 Windows 专项；后续代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
