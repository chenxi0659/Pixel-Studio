# Pixel Studio 2.0 · 2026-12-30 · 阶段 5 已验收，接阶段 6 导出

[速读](QUICK_READ.md) · [报告 62](速读报告/2026-12-30-62-离线素材全量验收通过.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案 §10](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1019-L1139) 和 §18 第 9 项已验收。`main` 应用、脚本及测试基线 `8fe79d1`，后续仅文档，未推送。下一项为 [§11.1 导出入口](PIXEL_STUDIO_DEVELOPMENT_PLAN.md#L1143-L1167)，尚未改动阶段 6 代码。

## B. 已完成改动

`main` 的素材提交为 `3b3354b`，未推送。[七个素材包](public/materials)共新增 2,957 张，加上 16 张原创共 **2,973 张**。其中 **1,880 张 Emoji** 已按九类整理，支持中文及表情字符搜索。报告 59 修复原创误走外部许可、HTML 回退页显示为正文、异步读包引发跨页误选。Windows 脚本已扩展 `--materials`。

十个候选来源中，Open Collage、Kitbitz、Mega Doodles、Open Source Stickers、OpenMoji、Iconify 和 SVGMoji 对应图源已有作品入库。Free Digital Scrapbooking、TAPED、Mistjar 受[再分发条款](src/library/sources/sites/README.md)限制，未收录。后续无需重复下载已入库内容，扩充时查[来源、固定版本和许可索引](src/library/sources/README.md)。

## C. 实测结果

- `8fe79d1` 类型、Lint、格式、832 单测和前端构建通过。Tauri release 用 Cargo 三任务完成，144,034,477 字节。`--materials` 断网实盘、收藏与重开通过，详见[测试](docs/TESTING.md)。未测安装包和冷启动全程网络。
- 打包后另验七包 2,988 份文件摘要，2,957 张新增图全部离线解码，96×96 采样均非空。`5-packs-` 13 批 54 文件 404/404，F 独立按 ID 核实，G 复核通过。一次 Ctrl+I 等候选择框超时，整批排除，拆组补齐后原并发 52 项也全过，原因未定。两版证据都已冻结，**无需重跑阶段 5、重新查旧清单或重新下载素材**。

## D. 下一步

1. 先做 §11.1。检查 `src/ui/navigation.tsx` 的文件菜单和顶栏、`src/ui/ExportDialog.tsx` 的 `initial.format` 和 `ExportDraft` 重试状态。先写用例：顶部 PNG、JPEG、WebP 分别打开对应格式设置，取消不导出，移除独立「图片导出设置」入口，最小窗口仍可操作。保留 Ctrl+E 原快捷导出语义，复验失败重试、剪贴板替身和三格式真实编码。
2. 同步调整依赖旧入口的 `tests/png-helpers.ts`、`tests/editor.spec.ts`、`tests/export-*.spec.ts` 和桌面脚本等，再做 §11.3 真实合成区域预览、框选移动与八柄、项目记忆，以及 §11.4 多层合并与分别写入。见[矩阵](docs/UPGRADE_MATRIX.md#11-导出--阶段-6)。

## E. 约束与排雷

内置上限 15,000 张，按题材去重，无需填满。新增素材须逐文件核实图稿商用、修改、再分发及署名条件。候选许可模板不能代替作品授权。导出不自动附署名。

阶段 6 复核透明预留边及非等比阴影。`Project` 唯一文档。保留 `.tools` 证据，代码变化用新前缀。`pnpm.cmd`、Python `-B`、Edge 前台分批。宿主在多个偶数分钟整中断过，失败目录勿覆盖。Windows 构建与本机验证命令见[报告 60 的测试记录](docs/TESTING.md)。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增顺延报告。
