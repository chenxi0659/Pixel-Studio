# Pixel Studio 2.0 · 2026-12-30 · 4B/4C 修复完成，接全量

[速读](QUICK_READ.md) · [报告 47](速读报告/2026-12-30-47-多窗口风格保护与键盘复验.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §8.1–3：风格应用、保留样式重排和自定义风格离线复用。保护草稿和跨窗口保存。

## B. 已完成改动

`main` 配方与文件 `f7ca868`，相框与面板 `7e115e3`，本机风格 `640af58`，草稿 `d934cf0`。随本单提交 `artPresets`、`ArtPresetDialog`、面板 CSS 及两份回归。风格写入用独立 Web Lock，禁止不可见新名称，旧记录仍可载入；确认后恢复焦点。未推送。

## C. 实测结果

G 复验草稿和并发通过，4C 专项 Edge 5 通过，补充隐藏字符后 808 单测、类型、Lint、格式和前端构建通过。详情和限制见[测试](docs/TESTING.md)。最终全量 Edge 及桌面待做。

## D. 下一步

1. `.tools/4c-run.cjs` 已准备，前缀 `4c-library-`。若无 `4c-library-list.json` 则 `node .tools/4c-run.cjs list`；否则先 `node .tools/4c-run.cjs check` 接余下文件，批次命令为脚本后接新批名、并发数和文件名（省略 `.spec.ts`）。不要复跑已核入项目。
2. 跑 `pnpm.cmd tauri build --no-bundle -- -j 2`。完整 Edge 核证后合并验收 [4B/4C](docs/PHASE4_ART.md)，更新矩阵、README 和下一阶段入口。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
