# Pixel Studio 2.0 · 2026-12-30 · 5 桌面通过，Edge 116/400

[速读](QUICK_READ.md) · [报告 55](速读报告/2026-12-30-55-桌面断网和收藏重启通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §10、§18 第 9 项：八类内置图案、断网预览插入、检索收藏、自定义包与艺术风格推荐。

## B. 已完成改动

`main` 5A 清单 `0e4af1b`，5B/C `f6bc9d9` 已提交，之后仅文档，未推送。无在途源码或测试。[使用说明](README.md#离线素材库)

## C. 实测结果

类型、Lint、格式、832 单测和双构建通过。`f6bc9d9` Windows 版实测断网解码 16 张、收藏插入、保存重开和撤销。Edge 全量 `5-offline-` 三批 `materials/startup/layouts` 16 文件 116/400，`library` 和 `presets` 中断项已补齐。见[测试](docs/TESTING.md)。未测安装包、桌面个人包导入。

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

**本轮主线**：`node .tools/5-run.cjs check` 查余项，不重建清单。接 `node .tools/5-run.cjs autosave 3 adjustments autosave-modes color-adjustments detail-adjustments`，再跑编辑、导入预算、图层、导出、裁剪、文字和项目。每批新名，前台分批执行，400 项独立核证后再验收。勿重复双构建和桌面专项。

## E. 约束与排雷

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
