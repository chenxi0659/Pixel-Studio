# Pixel Studio 2.0 · 2026-12-30 · 阶段 5 Edge 253/404

[速读](QUICK_READ.md) · [报告 61](速读报告/2026-12-30-61-素材预设启动和恢复回归.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案 §10](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1069-L1139) 的素材已完成首批入库。上限 15,000 张，优先覆盖不同题材，避免重复。Windows 专项通过，接阶段 5 剩余回归。

## B. 已完成改动

`main` 的素材提交为 `3b3354b`，未推送。[七个素材包](public/materials)共新增 2,957 张，加上 16 张原创共 **2,973 张**。其中 **1,880 张 Emoji** 已按九类整理，支持中文及表情字符搜索。报告 59 修复原创误走外部许可、HTML 回退页显示为正文、异步读包引发跨页误选。Windows 脚本已扩展 `--materials`。

十个候选来源中，Open Collage、Kitbitz、Mega Doodles、Open Source Stickers、OpenMoji、Iconify 和 SVGMoji 对应图源已有作品入库。Free Digital Scrapbooking、TAPED、Mistjar 受[再分发条款](src/library/sources/sites/README.md)限制，未收录。后续无需重复下载已入库内容，扩充时查[来源、固定版本和许可索引](src/library/sources/README.md)。

## C. 实测结果

- `8fe79d1` 类型、Lint、格式、832 单测和前端构建通过。Tauri release 用 Cargo 三任务完成，144,034,477 字节。`--materials` 断网实盘、收藏与重开通过，详见[测试](docs/TESTING.md)。未测安装包和冷启动全程网络。
- 新版 `5-packs-` 八批 35 文件 253/404。导出、裁剪、文字、项目、素材、艺术拼贴、启动、预设、迁移及恢复已齐；旧版 `5-offline-` 冻结，勿接跑。

## D. 下一步

1. `node .tools/5-packs.cjs check`，不重建清单或重跑桌面。余 19 文件 151 项，按 `node .tools/5-packs.cjs` 加以下参数接续，跳过已核入文件：
   - `modes 1 autosave-modes`
   - `edits 3 adjustments annotations collage color-adjustments decoration detail-adjustments drawing-tools edit-budget editor`
   - `imports 3 import-budget ink layer-budget layer-references marker opaque`
   - `layers 3 layer-context layer-style layer-tree`
2. F 独立核对 404 个唯一 ID，完成矩阵 §18 第 9 项与阶段验收。宿主多次在偶数分钟整中断，分批执行并按实际 JSON 计数。

## E. 约束与排雷

新增素材须核实图稿商用、修改、再分发及署名条件，按文件登记并校验。候选许可模板不能代替作品授权。导出不自动附署名。

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
