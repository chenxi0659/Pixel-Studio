# Pixel Studio 2.0 · 2026-12-30 · 5A 清单已核，5B/C 在途

[速读](QUICK_READ.md) · [报告 53](速读报告/2026-12-30-53-八类十六项清单通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §10、§18 第 9 项：八类内置图案、断网预览插入、检索收藏、自定义包与艺术风格推荐。

## B. 已完成改动

`main` `efd6656` 后提交 5A `src/library/` 清单、16 图、来源证据、校验、Vite 与单测，未推送。未提交的 5B/C：`library/{images,materials,storage}`、`ui/Material*`、工具栏、风格面板、编辑器入口、`model`、`assets`、`preset-edit` 及其余三份 `library*` 测试，勿覆盖。

## C. 实测结果

阶段 4 的 `.tools/4c-library-` 冻结。5A 清单 15/15、Node 独立校验、类型通过；5B/C 存储单测 9/9，Edge 首跑 7/8，受限库插入等待超过 5 秒，单独重试通过。见[测试](docs/TESTING.md)。未完成修复、全量与双构建。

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

**本轮主线**：先复现并修正 G 提示的磁盘原件失效、收藏与选图取消焦点、连续空白同名。再验收断网、插入、撤销、重开、4×、自定义包及推荐。`.tools/5-run.cjs` 和 `.tools/5-native.mjs --materials` 已备未跑。

## E. 约束与排雷

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
