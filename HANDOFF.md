# Pixel Studio 2.0 · 2026-12-30 · 阶段 5 许可与跨页选择已修复

[速读](QUICK_READ.md) · [报告 59](速读报告/2026-12-30-59-修复原创许可和跨页误选.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案 §10](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1069-L1139) 的外部素材已完成首批筛选和入库。用户将内置素材总上限调整为 15,000 张，优先覆盖不同题材，避免重复。阶段 5 仍待新版桌面验证及回归。

## B. 已完成改动

`main` 的素材提交为 `3b3354b`，未推送。[七个素材包](public/materials)共新增 2,957 张，加上 16 张原创共 **2,973 张**。其中 **1,880 张 Emoji** 已按九类整理，支持中文及表情字符搜索。报告 59 修复原创误走外部许可、HTML 回退页显示为正文、异步读包引发跨页误选。Windows 脚本已扩展 `--materials`。

十个候选来源中，Open Collage、Kitbitz、Mega Doodles、Open Source Stickers、OpenMoji、Iconify 和 SVGMoji 对应图源已有作品入库。Free Digital Scrapbooking、TAPED、Mistjar 受[再分发条款](src/library/sources/sites/README.md)限制，未收录。后续无需重复下载已入库内容，扩充时查[来源、固定版本和许可索引](src/library/sources/README.md)。

## C. 实测结果

- 修前 3 项均失败；修后含熊猫许可 4/4。类型、Lint、格式、832 单测和前端构建通过。G 复核完成。Tauri 单任务也在 Rust 编译中断，23,310,972 字节的 EXE 仍是旧版。
- `f6bc9d9` 旧版九批 331/400 已冻结，含补记的 `output` 和 `masks`，勿接跑。

## D. 下一步

1. 单独前台运行 `pnpm.cmd tauri build --no-bundle -- -j 1`，完成后 `node scripts/smoke-export-windows.mjs src-tauri/target/release/pixel-studio.exe --materials`。勿再用旧 `.tools/5-native.mjs`。
2. `node .tools/5-packs.cjs list`（新前缀且校验 public），先跑新版 `output`、`masks`、`text` 和 `files`，再按 `check` 补齐全量。预计 404 项。完成桌面与全量后更新矩阵 §18 第 9 项。

## E. 约束与排雷

新增素材须核实图稿商用、修改、再分发及署名条件，按文件登记并校验。候选许可模板不能代替作品授权。导出不自动附署名。

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
