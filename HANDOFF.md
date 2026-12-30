# Pixel Studio 2.0 · 2026-12-30 · 3G 桌面重启通过，Edge 全量中

[速读](QUICK_READ.md) · [报告 32](速读报告/2026-12-30-32-图层裁剪文字与像素通过.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

§7.6–7.9 已通过。接 3G（§12.1）：无草稿或未选择恢复时显示启动选择；明确恢复则进入恢复的项目。提供快速拼图、自由画布、新建、打开、最近项目，不自动打开上次文件。

## B. 已完成改动

`main` 代码基线 `d6fa267`，之后仅文档，未推送。`6172ee8` 原生列表、索引保护及拖放；`d97a6c4` 启动页、主题、拼图、恢复与内存副本关窗保护；`d6fa267` 旧测试入口和桌面脚本。G/E 复核通过，F 的五份隔离改动已整合。无遗留开发或子任务。

## C. 实测结果

类型、Lint、694 单测、Rust fmt 和 35、Python 15、前端与 Tauri 构建、隔离 WebView2 `--recent` 均通过。详见[测试](docs/TESTING.md)。`.tools/3g-start-` 基线 `d6fa267`，十二批 42 文件 335/377；`entry`、`child`、`imports`、`crop` 中断均已补齐。

## D. 下一步

`node .tools/3g-run.cjs check` 后接 `node .tools/3g-run.cjs files 2 privacy project`、`node .tools/3g-run.cjs ui 2 sampler text-placement tone-composite tooltip transform-budget`。只跑 pending，勿重建清单或重复桌面和构建。377 项全通过、唯一 ID 核实后更新矩阵和路线，完成 3G 验收。

## E. 约束与排雷

不重跑 3F 清单、双构建或旧 Windows 专项；后续代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，预览不写历史和草稿，跨版本另存为。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
