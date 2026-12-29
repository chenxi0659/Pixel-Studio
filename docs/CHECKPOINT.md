# Pixel Studio 2.0 检查点 · 2026-12-29 · 2C 已验收，接 2D

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 28](../速读报告/2026-12-29-28-引用与桌面验收.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 代码与进度

- `main` V1 存档 `44bf9e0`、交互与回收 `6343f9f`、指针修复 `fa857e9`，Edge 记录 `fe83a83`、`39bbe43`、`124cd11`，本次仅提交最终验收文档，未推送。无待提交的 2C 源码。根目录 PDF 和 `scripts/__pycache__/` 为无关未跟踪项。阶段 1 `4202fac`、2A `a9dd789`、2B `ce17bce` 已验收。
- `core/copyLayers.ts` 统一整批重映射，`store.ts` 校验剪切在同尺寸空板可粘贴、跟踪历史淘汰，`main.tsx` 在解码前结算输入并回收；画布过滤受限组合，列表支持取消拖排。旧项目不批量改写 ID。现有代码只读写 V1，独立打码层、图层树和迁移未实现。
- 两个默认 general 在共享目录只读并行，主线独占源码、Git、Edge 和桌面。可用 general/explore，Pirten 两个聊天模型，未公开并发硬上限。F 验证剪贴板 23 项及内存探针（坐标 25 组、容量 4 组、失败 11 种），G 用 Fabric 和 store 验证两类历史回收，另发现下述两例。无需再派首轮审查或重做存档探针。
- G 的两例在 Edge 修前 0/2，修后 `layer-references` 和 `phase3-regressions` 的 2C 专项 12/12，覆盖 Ctrl 选框间隙移动与删除、模拟触摸旋转和撤销。`engine.choose` 按触摸范围判断手柄，先处理明确命中层的多选切换，再同步 Fabric 即将拖动的选区。Vitest 36 文件 312 项、类型、Lint、前端构建通过，主 JS 842.72 kB 有大小提示。原生未改，Rust fmt、11 项和 Python 模拟 15 项见报告 21。

- `fa857e9` 最终 Edge 35 文件 223/223，六片 43+34+41+34+34+37。第 4、6 片宿主中断后已按文件补齐。`pnpm.cmd tauri build --no-bundle` 与 `node scripts/smoke-windows.mjs src-tauri/target/release/pixel-studio.exe` 在隔离 WebView2 通过，含三层组合合成剪切、文本引用粘贴、重选、撤销和重做。详见 [TESTING](TESTING.md)。无需再验 2C 基线。

## 下一步与风险

1. 2D 未开工。从 V1 样本和草稿兼容性测试开始，复用 `src/project/{budget,pack}.test.ts` 与 `tests/layer-references.spec.ts` 夹具。`schema.ts::validateProject` 限文档版本 1，`manifest.ts::parseManifest` 单独校验包清单版本 1，`draftStorage.ts` 再校验草稿外层版本。先定义 V2 字段与迁移规则，勿直接全局替换版本号。
2. `prepareProject` 供打开和恢复共用。迁移目标：完整校验后才换文档，不自动覆盖原件；重存和恢复保留显示、组、素材引用和像素，特别覆盖紧凑 V1 临界清单。未知版本、引用失效或超限均须安全拒绝，保留当前项目和历史。后续再做独立打码与树形列表。
3. 项目与草稿含原图，选中导出排除未选遮挡。未验物理触控、真实系统剪切、完整中文 IME、多屏 DPI、大项目压力、安装卸载、签名、远端 CI。保留旧工作树与 `.tools/PixelStudio-Export-51fec7b`，勿触碰用户剪贴板。
