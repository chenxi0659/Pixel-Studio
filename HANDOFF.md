# Pixel Studio 2.0 · 2026-12-30 · 阶段 5 已入库 2,973 张素材

[速读](QUICK_READ.md) · [报告 57](速读报告/2026-12-30-57-内置素材与Emoji入库.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案 §10](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1069-L1139) 的外部素材已完成首批筛选和入库。用户将内置素材总上限调整为 15,000 张，优先覆盖不同题材，避免重复。阶段 5 仍待新版桌面验证及回归。

## B. 已完成改动

`main` 的素材提交为 `3b3354b`，未推送。[七个素材包](public/materials)共新增 2,957 张，加上 16 张原创共 **2,973 张**。其中 **1,880 张 Emoji** 已按九类整理，支持中文及表情字符搜索。素材库支持来源筛选、分页、预览、收藏、插入及查看许可。

十个候选来源中，Open Collage、Kitbitz、Mega Doodles、Open Source Stickers、OpenMoji、Iconify 和 SVGMoji 对应图源已有作品入库。Free Digital Scrapbooking、TAPED、Mistjar 受[再分发条款](src/library/sources/sites/README.md)限制，未收录。后续无需重复下载已入库内容，扩充时查[来源、固定版本和许可索引](src/library/sources/README.md)。

## C. 实测结果

- `3b3354b` 类型检查、相关文件 Lint、15 项清单单测及 4 项 Edge 专项通过。屏蔽外网、允许本机服务时，连续插入 11 张并撤销成功。尚未验证此版 Tauri 打包及桌面断网重开。
- 历史基线 `f6bc9d9` 的 Windows 断网实测仅覆盖原有 16 张。Edge 七批 267/400 属于旧版回归记录，见[测试](docs/TESTING.md)。

## D. 下一步

1. 用 `3b3354b` 或后续代码构建桌面版，断网抽查 Emoji、相框、WebP 和许可详情，确认插入、保存、重开及撤销正常。
2. 先用 `node .tools/5-run.cjs check` 核对旧清单与新增用例。保留旧证据，新基线使用新前缀，接续导出、裁剪、文字及项目回归。旧版余项从 `node .tools/5-run.cjs output 3 export-clipboard export-formats export-retry picker png-area png-effects png-sized png` 对应的分组开始，再核对 phase2、phase3 和其余文件。

## E. 约束与排雷

新增素材须核实图稿商用、修改、再分发及署名条件，按文件登记并校验。候选许可模板不能代替作品授权。导出不自动附署名。

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
