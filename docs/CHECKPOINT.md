# Pixel Studio 2.0 检查点 · 2026-12-29 · 2C 指针专项通过

[交接](../HANDOFF.md) · [速读](../QUICK_READ.md) · [报告 24](../速读报告/2026-12-29-24-修饰键与触摸控制柄.md) · [矩阵](UPGRADE_MATRIX.md) · [进度](PROGRESS.md) · [实测](TESTING.md)

## 代码与进度

- `main` 交互、测试与报告 20–23 已提交 `6343f9f`，两处指针修复与新增测试随本检查点提交，未推送。根目录 PDF 和 `scripts/__pycache__/` 为无关未跟踪项。阶段 1 `4202fac`、2A `a9dd789`、2B `ce17bce` 已验收，2C 的 V1 存档校验在 `44bf9e0`。
- 现场已包含报告 22 所列修复，勿重复实现。`core/copyLayers.ts` 统一整批重映射，`store.ts` 校验剪切在同尺寸空板可粘贴、跟踪历史淘汰，`main.tsx` 在解码前结算输入并回收；画布过滤受限组合，列表取消拖排。`scripts/smoke-windows.mjs` 新增组合剪切与撤销，未实跑。
- 两个默认 general 在共享目录只读并行，主线独占源码、Git、Edge 和桌面。可用 general/explore，Pirten 两个聊天模型，未公开并发硬上限。F 验证剪贴板 23 项及内存探针（坐标 25 组、容量 4 组、失败 11 种），G 用 Fabric 和 store 验证两类历史回收，另发现下述两例。无需再派首轮审查或重做存档探针。
- G 的两例在 Edge 修前 0/2，修后 `layer-references` 和 `phase3-regressions` 的 2C 专项 12/12，覆盖 Ctrl 选框间隙移动与删除、模拟触摸旋转和撤销。`engine.choose` 按触摸范围判断手柄，先处理明确命中层的多选切换，再同步 Fabric 即将拖动的选区。Vitest 36 文件 312 项、类型、Lint、前端构建通过，主 JS 842.72 kB 有大小提示。原生未改，Rust fmt、11 项和 Python 模拟 15 项见报告 21。

## 下一步与风险

1. 最终清单 35 文件 223 项，按 [TESTING](TESTING.md) 从第 1 片跑 Edge，六片分别 43、34、41、34、34、37 项。Windows 用 `pnpm.cmd`，Playwright 自动启用 1420。
2. 构建 Tauri `--no-bundle` 并验隔离 WebView2。V2 迁移另开小阶段。
3. 项目与草稿含原图，选中导出排除未选遮挡。未验物理触控、真实系统剪切、完整中文 IME、多屏 DPI、大项目压力、安装卸载、签名、远端 CI。保留旧工作树与 `.tools/PixelStudio-Export-51fec7b`，勿触碰用户剪贴板。
