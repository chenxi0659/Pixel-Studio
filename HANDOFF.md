# Pixel Studio 2.0 · 2026-12-30 · 4A 已验收，4B 风格配方开工

[速读](QUICK_READ.md) · [报告 42](速读报告/2026-12-30-42-重排验收与风格配方开工.md) · [检查点](docs/CHECKPOINT.md) · [矩阵](docs/UPGRADE_MATRIX.md)

## A. 目标与验收

[长期方案](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) §18 第 8 项已验收。接 §8.1、8.2：给两种构图应用相框、撕纸、阴影、背景和装饰，支持调节重叠及大小差异。再重排保留样式。

## B. 已完成改动

`main` `3c4df1e` 已接回全量记录；应用与测试 `8c4afa5`。F、G 核证结束，四份在途说明已核对并随本单提交。4B 正在分析，尚无新代码。未推送。

## C. 实测结果

`node .tools/4a-run.cjs check` 确认 `4a-sides-` 14 批 50 文件 380/380，pending 空，最后五批名为 crop、text、pixels、storage、ui。已核对 EXE 哈希。沿用同代码单测 744、类型、Lint、格式、双构建，JS 975.09 kB 有提示，EXE 未实跑。详见[测试](docs/TESTING.md)。

## D. 下一步

1. 4A 无待跑或复核项。继续[4B](docs/PHASE4_ART.md)：接 `model.ts`、`artLayout`、`store`、`ArtCollagePanel`、图片装饰绘制、存档校验与旧件保护。应用一步可撤销，覆盖保存重开、取色及高倍 PNG。
2. 4C 自定义配方只存本机可校验参数，验证重启、坏数据和写入失败；勿把项目素材写入偏好。

## E. 约束与排雷

3G 清单已冻结，勿重跑；代码变化按新基线和新前缀验证。`.tools` 本机忽略，保留原证据。`Project` 唯一文档，不套用预设蒙版的防碰撞规则。`pnpm.cmd`、Python `-B`、Edge 前台分批。勿碰系统剪贴板、用户进程、旧工作树、原 PDF、pyc，不推送发布、主动压缩或换模型。每次更新本单新增当日顺延报告。
