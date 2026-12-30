# Pixel Studio 2.0 · 2026-12-30 · 3G 集成复验

[速读](QUICK_READ.md) · [报告 28](速读报告/2026-12-30-28-启动隔离与草稿超时复验.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

§7.6–7.9 已通过。接 3G（§12.1）：无草稿或未选择恢复时显示启动选择；明确恢复则进入恢复的项目。提供快速拼图、自由画布、新建、打开、最近项目，不自动打开上次文件。

## B. 已完成改动

`main` `a084458` 领先 17，未推送。接手时 **49 份修改、7 个新文件** 未提交。报告 27 后已加主题初始化、拖放和粘贴隔离、100 张拼图、同名最近项、暂停双写提示、删除超时复查及测试。无需重做。新文件：`src-tauri/src/project/recent.rs`、`src/ui/{StartScreen.tsx,start.css,theme.ts}`、`tests/{enterEditor.ts,startup.spec.ts,startup-create.spec.ts}`。

## C. 实测结果

`pnpm.cmd typecheck`、`git diff --check`、`.tools/3g-resume-28` 启动 Edge 两套 18/18 通过，覆盖 `3g-discard-red` 失败的两项。已格式化四个新改文件。原生、旧测试格式及整体验收待核。

## D. 下一步

核对 Rust `unavailable_index_at_startup_does_not_erase_saved_history_later`、收 G/E/F 复核并处理问题。按模块提交后生成独立 `3g-` 清单，按 ID 核验，跑单测、双构建及隔离 `scripts/smoke-export-windows.mjs … --recent`。

## E. 约束与排雷

不重跑 3F 清单、双构建或旧 Windows 专项；后续代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
