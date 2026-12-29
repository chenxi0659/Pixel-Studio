# Pixel Studio 2.0 · 2026-12-29 · 2E 独立打码层已开工

[速读](QUICK_READ.md) · [报告 36](速读报告/2026-12-29-36-独立打码开工.md) · [检查点](docs/CHECKPOINT.md) · [测试](docs/TESTING.md) · [路线](docs/ROADMAP.md)

## A. 目标与验收
2D 的项目、旧草稿迁移和失败回滚已验收。接[任务书 §4](PIXEL_STUDIO_DEVELOPMENT_PLAN.md) 独立打码层，暂称 2E。首批验收：旧图每个区域有独立身份，关联正确原图；跨图片同 ID 区域互不干扰；迁移、重存、恢复及撤销不改变旧图可见像素。先固定旧行为和容量边界。

## B. 已完成改动
接手 `main` 与 `origin/main` 同为 `646dd75`，工作区干净。`58091e8` 后仅有文档、原 PDF 和两个 pyc，后两类已由既有提交跟踪，保持原状。核对完成；2E 已启动 A/B/C/E 只读并行分析。新功能尚未验收。

## C. 实测结果
`pnpm.cmd typecheck`、`lint`、`test` 327/327、`e2e` 228/228、`build`、Rust fmt 与 11 项、Python 模拟 15 项通过。第 6 片中断后按文件拆跑，8 份通过记录已核。`pnpm.cmd tauri build --no-bundle`、`node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 通过，隔离 WebView2 恢复三层 V1 草稿，验证原记录、分组与 ID，移动后写 V2。主 JS 843.27 kB 有体积提示。详见[方法和范围](docs/TESTING.md)。

## D. 下一步
1. 已读任务书 §4、矩阵、迁移与打码相关代码；直接补 `tests/migration.spec.ts` 旧项目在裁剪、翻转、组变换和纯色遮挡下的基准像素，以及独立选择的失败用例。上节均为 2D 历史结果，无需重跑。
2. 定稿 `src/model.ts`、`core/references.ts` 的来源引用和独立身份，约定删图、显隐、锁定、排序、复制、仅选来源导出时的行为。先评估旧版区域拆层超过 10,000 层或 4 MiB 的处理，不能静默丢弃遮挡。2D 的版本号不代表已具备新图层。
3. 分批接入存档、历史、剪贴板、原图采样、列表与画布，按专项和独立复核结果再推进图层树和右键。

## E. 约束与排雷
`Project` 是唯一文档，保留列表挂载。旧程序不读 V2，建议另存。项目与草稿含原图，选中导出排除未选遮挡。Edge 前台串行，`4294967295` 分文件重跑，部分输出不计。勿推送、发布、改旧工作树、暂存原 PDF 或 `scripts/__pycache__/`、使用系统剪贴板或主动压缩、切换模型。每个可验收节点同步本单、速读、递增报告、检查点、路线、进度。
