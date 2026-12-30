# Pixel Studio 2.0 · 2026-12-30 · 阶段 5 开发中，外部来源单列

[速读](QUICK_READ.md) · [报告 52](速读报告/2026-12-30-52-十个外部来源留给后续模型.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §10、§18 第 9 项：八类内置图案、断网预览插入、检索收藏、自定义包与艺术风格推荐。

## B. 已完成改动

`main` `ef6fac5`，未推送。分析已收。`src/library/` 清单、绘图、存储、预览与入库校验、`src/ui/Material*`、工具栏、风格面板、`main`、`model`、`assets` 和相应测试在途，尚未提交。本次单独记录用户指定的外部分工。

## C. 实测结果

阶段 4 的 808 单测、双构建、389/389 Edge 及 Windows V2 双写和重启已验收，`.tools/4c-library-` 冻结。5A 尚无测试。V3 桌面实盘、安装包未测。

## D. 下一步

**用户指定：以下十个外部来源的素材文件留给用户另选的模型处理。** 来源见[长期方案 §10](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1069-L1139)。目前均未选定具体文件、未下载、未入库、未核验逐文件授权。仓库没有一批已下载待搬移的外部文件。后续交接请保留此清单直到用户指定的模型接手。

| # | 未收录来源 | 交给后续模型的工作 |
|---|---|---|
| 1 | [Open Collage](https://github.com/gwengo/open-collage) | 选取具体素材文件、固定版本并核验 |
| 2 | [Kitbitz Assets](https://github.com/CaptExcellent/kits-library-assets) | 同上 |
| 3 | [Mega Doodles Pack](https://github.com/MariaLetta/mega-doodles-pack) | 同上 |
| 4 | [Open Source Stickers](https://github.com/SaraVieira/open-source-stickers) | 同上 |
| 5 | [OpenMoji](https://github.com/hfg-gmuend/openmoji) | 同上 |
| 6 | Free Digital Scrapbooking | 原方案未给网址，先确认官方来源，再选文件、核验 |
| 7 | TAPED | 同上 |
| 8 | Mistjar | 同上 |
| 9 | [Iconify](https://iconify.design/) | 定位具体集合、原作者及文件，逐项核验 |
| 10 | [SVGMoji](https://svgmoji.com/) | 定位具体集合、原作者及文件，逐项核验 |

外部文件须另建来源与证明，记录原始链接、固定版本、文件路径、作者、许可原文、商用、修改、再分发、署名和其他义务。缺证据或权限不足不入库；不能套用仓库代码许可或本地原创记录。核准后再接校验、离线预览、插入与归档测试。

**本轮主线**：收齐 16 个本地图案，核对源码和摘要并接构建检查，验收断网、插入、撤销、重开、4×、自定义包及推荐。

## E. 约束与排雷

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
