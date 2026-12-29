# Pixel Studio 2.0 检查点 · 2026-12-29 · 2D 已复现超限打开

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 30](../速读报告/2026-12-29-30-迁移边界复现.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 代码与进度

- `main` 接手基线 `8c2d603`。2D 迁移核心 `0c03fba`，新增 Edge 用例，未推送。根目录 PDF 和 `scripts/__pycache__/` 为无关未跟踪项。阶段 1 `4202fac`、2A `a9dd789`、2B `ce17bce`、2C `fa857e9` 已验收。
- `src/model.ts` 接受 V1/V2 类型，`store` 新建空文档为 V2；`schema.ts` 对 V1/V2 完整校验，`migrateProject` 纯函数二次校验迁移结果。`manifest.ts` 独立处理 `formatVersion` 1/2 与文档版本矩阵，`pack.ts` 新写 V2 清单。V1 规范化后超预算时才保留复制后的原始清单，且保存前重验项目、文件元数据和内容 ID。
- `main.tsx` 打开项目在验证迁移成功前不结算当前文字/滑块输入；打开失败跳过全局素材回收，避免错误版本、引用失效或超限迁移改变当前文档与历史。草稿外层独立接受 V1/V2，自动保存写 V2；打开和恢复仍共用 `prepareProject`。
- 本轮两个默认 general 在共享目录只读并行，主线独占源码、Git、Edge 和桌面。可用 general/explore，Pirten 两个聊天模型，未公开并发硬上限。2D 的 F 复验版本与预算，G 审查打开与恢复。2C 的独立结果见报告 22–28。
- G 的两例在 Edge 修前 0/2，修后 `layer-references` 和 `phase3-regressions` 的 2C 专项 12/12，覆盖 Ctrl 选框间隙移动与删除、模拟触摸旋转和撤销。`engine.choose` 按触摸范围判断手柄，先处理明确命中层的多选切换，再同步 Fabric 即将拖动的选区。Vitest 36 文件 312 项、类型、Lint、前端构建通过，主 JS 842.72 kB 有大小提示。原生未改，Rust fmt、11 项和 Python 模拟 15 项见报告 21。

- 2D 上轮记录：Vitest `319/319`、`pnpm typecheck`、`pnpm lint` 通过。新增 `src/project/manifest.test.ts` 与旧 V1 ZIP/V2 重存夹具；已改为显式 V1 清单。本轮重跑 `manifest`、`pack`、`draftStorage`、`autosave`、`project-state`、`budget-size` 六文件 76/76。Edge、前端构建、Tauri 构建和 WebView2 尚未重跑。

## 下一步与风险

1. 2D 核心已落地。从 V1 样本和草稿兼容性测试扩展到 V2：`schema.ts::validateProject/migrateProject`、`manifest.ts::parseManifest`、`index.ts::prepareProject`、`pack.ts` 和 `draftStorage.ts` 均已版本分层；不能把三个 `version` 全局替换。
2. `prepareProject` 供打开和恢复共用。迁移目标是完整校验后才换文档，不自动覆盖原件；重存和恢复保留显示、组、素材引用和像素。未知版本、版本错配、引用失效或 V2 超限安全拒绝；合法但迁移后超预算的 V1 紧凑清单只保留经过校验的原始表示，任何编辑都重新按 V2 测量。
3. F/G 已收齐，主线修前类型、Lint 通过，`tests/migration.spec.ts` 3/4。修复 `prepareProject` 的 V2 规范化超限、保存入口错版、原始清单版本、关闭失败回滚改写旧草稿、失败任务后素材回收。接定向复验及全量。独立打码层和树形列表仍未实现。
4. 项目与草稿含原图，选中导出排除未选遮挡。未验物理触控、真实系统剪切、完整中文 IME、多屏 DPI、大项目压力、安装卸载、签名、远端 CI。保留旧工作树与 `.tools/PixelStudio-Export-51fec7b`，勿触碰用户剪贴板。
