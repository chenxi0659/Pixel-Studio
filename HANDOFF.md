# Pixel Studio 2.0 · 2026-12-30 · 阶段 5 桌面构建与回归

[速读](QUICK_READ.md) · [报告 58](速读报告/2026-12-30-58-接回旧版导出裁剪与新构建.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案 §10](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1069-L1139) 的外部素材已完成首批筛选和入库。用户将内置素材总上限调整为 15,000 张，优先覆盖不同题材，避免重复。阶段 5 仍待新版桌面验证及回归。

## B. 已完成改动

`main` 的素材提交为 `3b3354b`，未推送。[七个素材包](public/materials)共新增 2,957 张，加上 16 张原创共 **2,973 张**。其中 **1,880 张 Emoji** 已按九类整理，支持中文及表情字符搜索。素材库支持来源筛选、分页、预览、收藏、插入及查看许可。

十个候选来源中，Open Collage、Kitbitz、Mega Doodles、Open Source Stickers、OpenMoji、Iconify 和 SVGMoji 对应图源已有作品入库。Free Digital Scrapbooking、TAPED、Mistjar 受[再分发条款](src/library/sources/sites/README.md)限制，未收录。后续无需重复下载已入库内容，扩充时查[来源、固定版本和许可索引](src/library/sources/README.md)。

## C. 实测结果

- `3b3354b` 类型检查、相关文件 Lint、15 项清单单测及 4 项 Edge 专项通过。屏蔽外网、允许本机服务时，连续插入 11 张并撤销成功。尚未验证此版 Tauri 打包及桌面断网重开。
- `f6bc9d9` 旧版九批 331/400 已冻结，含原先漏记的 `output` 和 `masks`。`5-run.cjs check` 因源码变化正确拒绝接跑，不要再跑旧版。新版类型和前端构建通过，Tauri 两次中断，目录内 23,310,972 字节的 EXE 仍是旧版。

## D. 下一步

1. 降低桌面构建并发。`.tools/5-native.mjs` 固定检查 16 张，不适用于新版；在正式 Windows 脚本中补 `--materials`，断网抽查熊猫、影院宽银幕相框、赛博朋克涂鸦板和各自许可，确认插入、保存、重开及撤销。
2. 收 G 审查，冻结应用与脚本后再 `node .tools/5-packs.cjs list`（新前缀且校验 public），先跑新版 `output`、`masks`、`text` 和 `files`，再按 `check` 补齐全量。预计 401 项。补全单测、Lint、使用说明和矩阵。

## E. 约束与排雷

新增素材须核实图稿商用、修改、再分发及署名条件，按文件登记并校验。候选许可模板不能代替作品授权。导出不自动附署名。

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
