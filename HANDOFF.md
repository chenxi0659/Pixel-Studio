# Pixel Studio 2.0 · 2026-12-30 · 3E 预设专项已过，接背景锁保护

[速读](QUICK_READ.md) · [报告 04](速读报告/2026-12-30-04-预设专项通过与背景锁复现.md) · [检查点](docs/CHECKPOINT.md) · [阶段 3](docs/PHASE3.md)

## A. 目标与验收

3E：创建、预览、应用和编辑。验收父级只能平移和等比、禁入普通组，旧文件不被自动升降版；预设内隐藏打码已有显式恢复入口，V3 重开拦截→恢复→撤销→重做导出像素专项已通过。全量前端、Rust/Python 回归、前端构建和 Tauri 桌面构建已通过，待完整 Edge 清单后再进入 3F。

## B. 已完成改动

`main` `cba4c5c` 后接回 store、model、PresetEditor、PrivacyPanel 与三份预设测试。主线采纳 F 的建议，补四角重做、单图与全部打码恢复、项目历史与锁的精确断言。G 的 150 组静态组合通过，但锁定图片背景仍可被替换。未推送。

## C. 实测结果

修背景锁前 `.tools/3e-final-` 的 `interactions` 18/18、`render` 21/21，累计 60/342；`recovery` 中断无 JSON 不计。主线复验 Vitest 59 文件 656/656、类型、Lint、七文件格式。报告 01–02 的前端、Rust fmt 和 24、Python 15、Tauri 构建通过；复核 EXE 哈希一致，未实跑。主 JS 944.58 kB 体积提示仍在。

## D. 下一步

1. `presetEdit.backgroundFor` 和 `PresetEditor` 防止替换锁定背景、带锁定打码的背景。显式解锁副本不影响原件或隐藏状态，须验撤销重做。修改业务后用独立前缀重新验收，修前 60 项不能混入。勿重查报告 112 的角点或旧清单。
2. Edge 通过后更新 `docs/TESTING.md`、`docs/UPGRADE_MATRIX.md`、`docs/ROADMAP.md`、`docs/PROGRESS.md`、本交接和速读报告，审阅全部未提交文件后提交但不推送。3F 前继续拒绝剪切与删除预设。

## E. 约束与排雷

不重跑 `5e3c27f` 已过四组 Windows 测试。`Project` 唯一文档；预览不写项目、历史或草稿，V2/V3 互换只走另存为。`pnpm.cmd`、Python `-B`，Edge 前台分批，宿主中断不计。恢复入口只清除 `hidden`，保留锁。禁止操作系统剪贴板、用户进程、旧工作树、原 PDF、pyc；不推送、发布、主动压缩或换模型。报告按本机日期顺延，不覆盖旧报告。
