# Pixel Studio 2.0 · 2026-12-30 · 3G 启动分流开发中

[速读](QUICK_READ.md) · [报告 26](速读报告/2026-12-30-26-启动与最近项目开工.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

§7.6–7.9 已通过。接 3G（§12.1）：无草稿或未选择恢复时显示启动选择；明确恢复则进入恢复的项目。提供快速拼图、自由画布、新建、打开、最近项目，不自动打开上次文件。

## B. 已完成改动

接手 `main` `7fb2218` 干净，已核实 `7d460bb` 后仅文档。3G 分工中：F 新建 `tests/startup.spec.ts`，B 只迁移既有 Edge 入口，C 新建 `StartScreen.tsx` 和 `start.css`，E 负责 Rust 最近项目。主线独占其余改动、验收和提交。未推送。

## C. 实测结果

`3f-center-` 18 批、47 文件、358/358；`check` 和独立 Python 核对一致。`recovery`、`edits`、`imports` 中断均已补齐，**3F 无待跑项**。类型、Lint、691 单测、双构建通过，原生 24、Python 15 沿用报告 16。主 JS 958.19 kB 有体积提示。本版 EXE 未实跑，Edge 的原生 IPC 为模拟。

## D. 下一步

3G 尚无通过记录。先完成启动分流、尺寸新建和快速拼图测试，再接页面。`useRecovery.tsx` 的 `ready(candidate)` 明确恢复，`ready()` 未恢复；仅在进入编辑器时启用编辑快捷键、拖放和剪贴板。保留真实草稿确认，既有编辑用例显式点自由画布。同步桌面冒烟脚本。

Rust `list_recent_projects` 只传 `{id,name}`，`open_recent_project({id})` 点击时重新检查文件，复用 `prepareProject` → `activateProject` → 发布素材和切换文档。旧令牌不持久化，不开放任意路径。取消或失败保留现有项目、历史与授权。快速拼图导入 2–100 张后复用 3E 布局、预览和应用。

## E. 约束与排雷

不重跑 3F 清单、双构建或旧 Windows 专项；后续代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
