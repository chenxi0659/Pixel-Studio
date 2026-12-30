# Pixel Studio 2.0 检查点 · 2026-12-30 · 阶段 6 导出

[交接](../HANDOFF.md) · [进度](PROGRESS.md) · [测试](TESTING.md)

## 当前检查点 · 报告 63

- `main` 接手 `514a6ca` 领先 57，工作区干净，核对 `8fe79d1` 后应用无变化。仅提交开工记录，未推送。6A 测试在途，最小窗旧入口 0/1。详见[交接 B–D](../HANDOFF.md#b-已完成改动)。
- Windows、pnpm.cmd、Node、Cargo、Python 可用，Pirten 两款聊天模型，无公开并发上限。旧单轮子会话不能跨父续派，已取回 5 份导出交付。四名默认 general 同区按文件隔离：F 迁移旧像素回归，B 选区几何，E 原生写入，G 只读。主线 UI、集成、Edge、构建和提交。

## 历史 · 报告 62

- `main` 接手 `4a1626d`，代码提交 `8fe79d1`，本批前 `913bca6` 领先 56。本次仅交文档，无在途开发或分工，未推送。Git 核对应用、素材、测试、脚本、配置与 `8fe79d1` 一致。
- 主线核验 Windows 断网项目重启，另从已构建 EXE 核对七包全部 2,988 份文件和 2,957 张图。832 单测、类型、Lint、前端与 Tauri release、Edge 13 批 404/404 通过。F 独立核对 404 个 ID，G 复核许可、翻页、桌面验证和阶段范围，均已结束。首轮 Ctrl+I 超时见[测试](TESTING.md)，复验原并发 52/52，根因未定。
- 未测安装包、冷启动全程网络和 Windows 本机自定义包导入。JS 1,067.22 kB 体积提示。阶段 5 无待复跑项，§11 尚未开发，接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 61

- `main` `af58861` 领先 55，未推送，应用与测试仍为 `8fe79d1`。本批仅提交文档。新增四批 120 项，35 文件 253/404。Windows 见报告 60。剩四组及独立核对见[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 60

- `main` `8fe79d1`，领先 54，工作区干净，本单仅交验收记录，未推送。Cargo release 成功，隔离 Windows 断网实盘及重开通过。`.tools/5-packs.cjs` 对照含 public 的 Git 输入，已核四批 133/404。未测冷启动全程网络和安装包。接[交接 D](../HANDOFF.md#d-下一步)，勿重跑前四批或桌面专项。

## 历史 · 报告 59

- `main` `79bc686` 领先 53，未推送。随单提交 `MaterialLibrary`、原创来源说明及复核摘要、两个 Edge 文件、桌面脚本与说明。G 只读审查两问题，F 仅改 `tests/library.spec.ts` 补三项，主线修复、整理脚本和复验，G 复核通过，无在途分工。
- 3 项先红后绿，修后类型、Lint、832 单测、前端通过。桌面编译中断，未实测，未建新清单，详见[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 58

- `main` 接手 `4a1626d` 领先 52、干净；`3b3354b` 之后仅文档，未推送。本批提交开工记录。本机 `.tools/5-packs.cjs` 已备，未生成清单。
- Windows、Node 24.18、pnpm.cmd、Cargo、Python 3.14。Pirten 两款聊天模型，工具未列并发上限。发现上一会话 8 个单轮子会话，跨父会话无法续派，已取回 4 份交付记录。两名默认 general 同区只读：F 核证已交，G 复核新增素材加载和许可；主线独占修改、构建、Edge、提交。
- 旧版 331/400 冻结。新版类型通过，Tauri 调用的前端构建通过，桌面构建两次退出 4294967295，未运行旧 EXE。按[交接 D](../HANDOFF.md#d-下一步)接续。

## 历史 · 报告 57

- `main` 代码基线 `3b3354b`，本次交接前领先 51 个提交，工作区干净，未推送。本次仅同步文档，无在途源码。
- [内置素材](../public/materials)新增 2,957 张，共 2,973 张，含 1,880 张 Emoji。上限 15,000 张，保留搜索别名和逐图许可。三站受限未收录，详见[素材续接](../src/library/sources/README.md)。
- 类型、相关 Lint、15 项清单单测和 4 项 Edge 专项通过。已复核七包清单数量。本次文档更新未重跑测试。旧版 267/400 不计入新基线验收。
- 按[交接 D](../HANDOFF.md#d-下一步)验证桌面打包后的断网读取、插入、保存、重开和撤销，再核对新旧用例并继续回归。

## 历史 · 报告 56

- `main` `4c35fa2` 领先 49，仅验收文档，未推送。`f6bc9d9` 七批 267/400，自动保存中断已补齐，接[交接 D](../HANDOFF.md#d-下一步)余 19 文件 133 项。

## 历史 · 报告 55

- `main` `f6bc9d9` 已核提交，领先 48，未推送，仅新增验收文档。Windows 隔离断网、保存、重启通过。Edge 116/400，余 38 文件 284 项，按[交接 D](../HANDOFF.md#d-下一步)接续。十个外部候选保留给用户指定模型。

## 历史 · 报告 54

- `main` `0e4af1b` 领先 47，十六个开发文件随单提交，未推送。主线集成 E 库和 F 插入回归，修复 G 三项并收到只读复核，无在途分工。832 单测、前端与专项 11 项通过，接[交接 D](../HANDOFF.md#d-下一步)的桌面和全量。外部候选仅留名单。

## 历史 · 报告 53

- `main` `efd6656` 领先 46，提交 5A 清单、构建校验和文档，未推送。两名绘图、E 存储、F 插入、G 独立审查的 general 已交付。主线逐份核对 XML 元素、属性、尺寸、引用及 SHA-256。5A 单测 15 通过，5B/C 在途与 G 的三项复核见[交接 B–D](../HANDOFF.md#b-已完成改动)。阶段 5 未全量及构建。

## 历史 · 报告 52

- `main` `ef6fac5` 领先 45，未推送。仅提交分工交接；七个跟踪文件、素材库目录、UI 及测试新增在途，见[交接 B–D](../HANDOFF.md#b-已完成改动)。5A 校验尚缺审核摘要和构建入口，未实测。用户明确把十个外部来源交给另选模型，后续保留名单。
- 同工作区按文件隔离：四名 explore 分析已收，两名 general 分写纸品相框纹理和贴纸自然文字印章，E 写本机库和单测，F 写插入回归。主线清单、共享接口、界面、集成、复验与提交。

## 历史 · 报告 51

- `main` `e1e271d`，领先 44，接手干净、未推送，提交本次开工文档。`git diff --stat 8a463e9..HEAD` 全是文档。5A 未测。接[交接 D](../HANDOFF.md#d-下一步)。
- Windows、Node 24.18、pnpm.cmd、Python 3.14、Cargo；Pirten 两款聊天模型，并发上限未公开。四名默认 explore 共用工作区只读，A 事务、B 绘制、C 入口、E 本机持久化，主线独占接口、集成、验收和文档。

## 历史 · 报告 50

- `main` `9f2de35` 领先 43，本单仅提交验收和使用文档，无在途开发文件，未推送。源码、配置和测试 `8a463e9`，808 单测、双构建、Edge 11 批 389/389，F 独立核证；主线隔离 Windows V2 实盘及重启通过。未实测 V3 桌面双写及安装包。见[交接 B–E](../HANDOFF.md#b-已完成改动)。
- 四名默认 general 已结束：A 偏好单测，F 几何和清单，两名 G 分别复核归档和偏好。主线修复、集成、验收和文档。4B/C 无待跑项。下一步 §10 建立逐文件授权记录，缺许可时禁止收录，随后验证离线插入和存档。

## 历史 · 报告 49

- `main` `ee6aab7` 领先 42，仅文档，未推送。代码 `8a463e9` 双构建通过、EXE 未实跑。累计 298/389，余 11 文件 91 项按[交接 D](../HANDOFF.md#d-下一步)接续。

## 历史 · 报告 48

- `main` `8a463e9` 领先 41，本批仅文档，未推送。桌面构建通过，EXE 未实跑，Edge 143/389。`drafts` 已补齐；余 246 按[交接 D](../HANDOFF.md#d-下一步)接续。

## 历史 · 报告 47

- `main` `d934cf0` 领先 40，五开发文件及文档随单提交，未推送。两名 G 分别复验草稿和多窗口，主线补不可见连接符、盲文空白和编码同名回归。808 单测和前端通过。接[交接 D](../HANDOFF.md#d-下一步)全量及桌面。

## 历史 · 报告 46

- `main` `640af58` 领先 39，六份开发文件和文档随单提交，未推送。草稿 10 秒回归先红后绿，802 单测、前端构建通过。G 提出 4C 双窗口、名称和焦点问题，先修再全量，见[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 45

- `main` `7e115e3` 领先 38，本批六开发文件和文档随单提交，未推送。4C 的 22 单测、3 Edge 已过，未全量及构建。详见[交接 B–D](../HANDOFF.md#b-已完成改动)。先修 G 发现的草稿期限重置，再验收。
- 同报告 44 环境。F/G 已交 4B 复核；另两名默认 general 同区隔离，A 仅新增 `tests/art-presets.test.ts`，G 只读审查 4C。主线偏好、交互、进程重启、修复、文档和提交。

## 历史 · 报告 44

- 2026-12-30，`main` 接手 `f7ca868` 领先 37，随本单提交已暂存八文件及文档，未推送。4B 定向通过，未全量及构建；详见[交接 B–D](../HANDOFF.md#b-已完成改动)。下一步收复核及 4C 本机自定义配方。
- Windows、Node 24.18、pnpm.cmd、Python 3.14、Cargo，Pirten 两款聊天模型，未公布并发上限。两名默认 general 共享含暂存改动的工作区：F 独立几何验证限 `.tools/4b-f45/`，G 只读存档复核，主线集成、Edge、交接与提交。

## 历史 · 报告 43

- `main` 接手 `7c02cc5` 领先 35，未推送。本单仅提交交接记录；8 修改 2 未跟踪的合同、命令、相框算法与写入保护均在工作区，见[交接 B–D](../HANDOFF.md#b-已完成改动)。4B 尚未跑测试，4A `8c4afa5` 已冻结。下一步接 UI 和绘制、补齐读写与像素验证。
- Windows、Node 24.18、pnpm.cmd、Python 3.14、Cargo，Pirten 两款聊天模型，工具未列并发上限。四名默认 general 共用在途工作区，按文件隔离：A 事务单测、B 相框绘制、C 面板、E 归档单测；主线负责接口、集成、Edge、文档、提交。

## 历史 · 报告 42

- `main` `3c4df1e` 领先 34，随本单收录原四文档并修正矩阵基线、透明度说明和选边表述。未推送。应用和测试 `8c4afa5`，F 核实 380 个唯一 ID，G 核对 §18 第 8 项通过，4A 冻结。EXE 未实跑。四名默认 explore 同区只读 A 状态、B 绘制、C 界面、E 旧件授权分析；4B 尚无开发改动。接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 41

- `main` `384248e` 领先 33，未推送，已有四份文档在途，无未跟踪项目文件。`8c4afa5` 后仅文档变化。已核入最后五批 114 项，380/380，EXE 哈希同报告 39，未实跑。接[交接 D](../HANDOFF.md#d-下一步)，不复跑。
- Windows、Node 24.18、pnpm.cmd、Python 3.14、Cargo，Pirten 两款聊天模型，工具未列并发上限。两名默认 general 同区只读：F 独立核证，G 复审验收范围。主线独占代码、交接和提交。

## 历史 · 报告 40

- `main` `4298f81` 领先 32，未推送，仅文档在途。`8c4afa5` 九批 34 文件 266/380，`imports` 中断以 `budget`、`refs` 补齐。接[交接 D](../HANDOFF.md#d-下一步)五批 114 项，EXE 未实跑。

## 历史 · 报告 39

- `main` `8c4afa5` 领先 31，未推送，仅文档在途。修后桌面构建通过，EXE 未实跑。`4a-sides-` 13 文件 119/380，`recovery` 中断以 `drafts` 和 `autosave` 补齐。接[交接 D](../HANDOFF.md#d-下一步)。上版清单 `4a-board-` 不再使用。

## 历史 · 报告 38

- `main` `a7e31e4` 领先 30，随本单提交布局与回归两文件，未推送。G 独立只读审查通过，F 报告 ±45° 侧边问题，主线复现修复后 F 已复核。前端和单测见[测试](TESTING.md)。修前 `4a-board-` 冻结 73/380，修后桌面构建及 `4a-sides-` 见[交接 D](../HANDOFF.md#d-下一步)，勿混用。

## 历史 · 报告 37

- `main` 接手 `9bbc52a` 领先 29，三份修改和两份未跟踪均随本单提交，未推送。五文件、实测和复验操作见[交接 B–D](../HANDOFF.md#b-已完成改动)。全量单测 743 通过，未完成新 Edge 和桌面构建。`.tools/4a-run.cjs` 现成，无须复制旧脚本。
- Windows，pnpm.cmd、Node、Cargo、Python 可用，Pirten 两款聊天模型、未列并发上限。两名默认 general 同区隔离，F 仅 `.tools/4a-f37` 数值复核，G 只读独立审查；主线接回旧 E 等工作、整合、验证、文档和提交。

## 历史 · 报告 36

- `main` 接手 `8242b95` 领先 28，已跟踪改动两份、未跟踪四份，开发文件随本单提交，未推送。重排按 ID 排序后用种子打乱，再回填选中位置。测试与接续见[交接 B–D](../HANDOFF.md#b-已完成改动)。本版尚无 Edge 和构建记录。
- Windows、Node 24.18、pnpm.cmd、Python 3.14、Cargo；Pirten 两款聊天模型，未列并发上限。三名默认 general 同区隔离：E 仅写旧版归档单测，F 仅 `.tools/4a-f`，G 只读。主线负责整合、交互和像素、Edge、文档及提交。

## 历史 · 报告 35

- `main` `5b32949` 领先 27，开工前干净，仅文档在途，未推送。应用和测试仍为 `d6fa267`。3G 不再复跑。4A 复用 `Layer` 和 `commit`，只重排选中位置。暂无新测试。接口、验收和接续操作见[交接 D](../HANDOFF.md#d-下一步)与[阶段 4](PHASE4_ART.md)。
- 同报告 33 环境，同区四名默认 explore 只读分析 A 事务、B 画布、C 交互、E 归档。主线独占公共接口、集成、Edge、文档和提交。

## 历史 · 报告 34

- `main` `c5591de` 领先 26，仅验收文档在途，未推送。应用及测试基线 `d6fa267`。F 独立核实 14 批 377 个唯一 ID 全过，G 复核启动和恢复范围通过，分工已收。主线核对 `main.tsx` 分流、原生列表及测试，更新矩阵 §12.1、§18、阶段记录和 README。索引占用可能显示空列表。桌面、构建、未测项见[测试](TESTING.md)。
- 3G 清单冻结，无待复跑项。阶段 4 尚未开发，先按[交接 D](../HANDOFF.md#d-下一步)验证重排保留原样式、未选层和一步历史，再接配方。

## 历史 · 报告 33

- `main` 接手 `1d69bf4` 领先 25、干净，无未跟踪项目文件。与 `d6fa267` 差异全为文档，本次仅交文档，未推送。`check` 核入既有 `files`、`ui` 42 项，合计 377/377。EXE SHA-256 与报告 29 一致。无待跑批次。接[交接 D](../HANDOFF.md#d-下一步)复核及更新矩阵。
- Windows，Node 24.18、pnpm.cmd、Python 3.14、Cargo 可用。Pirten 两款聊天模型，工具未公布并发上限。默认 general 两名共用工作区只读：F 核验 14 批、G 复核启动与恢复范围，主线核对基线和交付，独占文档及提交。

## 历史 · 报告 32

- `main` `5408ab5` 领先 24，代码 `d6fa267`，仅文档在途，未推送。十二批 335/377，`crop` 已由 `masks` 补齐。剩七个文件 42 项，按[交接 D](../HANDOFF.md#d-下一步)继续。

## 历史 · 报告 31

- `main` `f740280` 领先 23，代码 `d6fa267`，仅文档在途，未推送。八批 222/377，`imports` 已由 `budget`、`refs` 补齐。余 155 项按[交接 D](../HANDOFF.md#d-下一步)继续。

## 历史 · 报告 30

- `main` `a34b0fd` 领先 22，仅文档在途，未推送。应用测试仍为 `d6fa267`。3G 四批 116/377，`render` 25、`reopen` 26、`recovery` 46 已核入。余 261 项，接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 29

- `main` `d6fa267` 领先 21，仅文档在途，未推送。三份模块提交见[交接 B](../HANDOFF.md#b-已完成改动)。E 复现索引覆盖，G 指出关窗风险，主线修复后均复核通过。F 核 29 份旧文件、改 5 份；主线补桌面临时目录与文件保护、集成和实测。分工已结束。
- 694 单测、35 原生、15 Python、双构建、隔离 Windows 重启通过。前端体积提示及历史格式见[测试](TESTING.md)。全量仅核入 `startup` 19/377；[交接 D](../HANDOFF.md#d-下一步)接预设。未做安装包、其他桌面专项。

## 历史 · 报告 28

- `main` `a084458` 领先 17，56 个开发文件在途，未推送。`src/project/useRecovery.tsx` 已复用 `checkBackup` 验证丢弃超时，`main.tsx` 仅编辑时接收图片。类型及两套启动 Edge 18/18 通过。继续[交接 D](../HANDOFF.md#d-下一步)，勿重复补拖放。
- Windows、Node 24.18、pnpm.cmd、Cargo、Python 3.14；Pirten 两款聊天模型，未列并发上限。三名默认 general 同区只读：G 草稿和入口、E 原生与 Cargo、F 旧测试及 Python；主线独占修改、Edge、构建、文档与提交。

## 历史 · 报告 27

- `main` `c9f0747` 领先 16，未推送。43 份修改、6 个新增见[交接 B](../HANDOFF.md#b-已完成改动)，仍在工作区。启动页与原生最近项目已接通。类型单独重试、Lint、启动 Edge 12/12 通过；整体验收、真实 EXE 未做。下一步按[交接 D](../HANDOFF.md#d-下一步)。
- Windows、Node 24.18、pnpm.cmd、Cargo、Python 3.14，Pirten 两款聊天模型，未公布并发上限。默认 general 三名同区只读：G 状态与草稿、E 原生复核和 Cargo、F 测试入口及 Python；主线独占开发、Edge、交接与 Git。

## 历史 · 报告 26

- 接手 `main` `7fb2218` 领先 15，工作区干净、无未跟踪项目文件。对比 `7d460bb` 仅文档，未推送。本次开工记录随文档提交，尚无 3G 测试结果。接[交接 D](../HANDOFF.md#d-下一步)。
- Windows，Node 24.18、pnpm.cmd、Cargo、Python；Pirten 两款聊天模型，工具未列并发上限。四名默认 general 同区按文件隔离：F 启动分流测试、B 既有测试入口、C 启动页、E Rust 最近项目。主线做集成、快速拼图、脚本、Edge、验收与提交。

## 历史 · 报告 25

- `main` `f87d196` 领先 14，本次仅提交验收文档，未推送。源码、测试、原生和配置同 `7d460bb`。`src/render.ts` 保留放大矩阵、缩小先合成尺寸；`preset.spec.ts` 加四路像素对照，`preset-child.spec.ts` 加换图重开和撤销分支。F 核证与数值、G 范围复核均结束，主线已整合，无在途改动。
- `3f-center-` 18 批 47 文件 358/358，独立 Python 核验唯一 ID、测试位置、通道与结果。无待补跑批次。类型、Lint、格式、691 单测和双构建见报告 20，Rust 24 和 Python 15 见报告 16。JS 958.19 kB 提示，本版 Windows EXE 未实跑。矩阵 §6.2、§7、§18 和使用说明已同步。
- 3G 尚未开发，按[交接 D](../HANDOFF.md#d-下一步)先测草稿检查到启动页的分流。确认恢复应直接进入项目，其余显示启动页；最近项目只允许显式点击后重新授权，取消与失败不损坏当前文档。旧清单保持冻结。

## 历史 · 报告 24

- `main` `d181741` 领先 13，仅文档在途，未推送。`7d460bb` 的 `3f-center-` 十五批 316/358，裁剪、蒙版、文字和 PNG 通过。余 42 项及本版 EXE 未验，接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 23

- `main` `edbc4f7` 领先 12，仅文档在途，未推送。`7d460bb` 十二批 244/358，`imports` 已用 `budget` 和 `refs` 补齐。余 114 项及本版 EXE 未验，接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 22

- `main` `2558e0b` 领先 11，仅文档在途，未推送。应用与测试同 `7d460bb`，Edge 八批 168/358，`tools` 已补齐 `edits`。余 190 项及本版 EXE 未验，接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 21

- `main` `7d460bb` 领先 10，仅文档在途，未推送。新清单 `3f-center-` 四批 9 文件 74/358，预设和迁移恢复无需复跑。未测 284 项及本版 EXE，接[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 20

- `main` `e4a8bf7` 领先 9，本次提交绘制、两份测试和说明，未推送。G 复核 §7，主线补删除回选与三种重开；F 复核修复后主线保留撤销接复用的连续操作。无在途分工。修后 8 项绘制、3 项重开、1 项追加分支、691 单测及双构建通过。EXE `3E382759…B433F6C3` 未实跑。旧全量结果失效，按[交接 D](../HANDOFF.md#d-下一步)跑 `3f-center-` 再验收。

## 历史 · 报告 19

- `main` `ae6ee36` 领先 8，接手干净无未跟踪项目文件，本批仅文档，未推送。Windows、Node 24.18、pnpm.cmd、Cargo、Python 3.14。Pirten 两款聊天模型，工具未列并发上限。默认 general 两名同区只读：F 核批次，G 核需求，主线独占改动、Edge 和提交。
- `3f-final-` 47 文件 357 项，`child` 25 项通过，`render` 整批未计，拆分 PNG 单独复现一像素差异。未完成 Edge 全量，EXE 未实跑。接[交接 D](../HANDOFF.md#d-下一步)，修改应用后须换新清单。

## 历史 · 报告 18

- `main` `2dc0ef4` 领先 7，未推送。`render.ts` 和 `preset-render.spec.ts` 随本单提交。F 极值修复 Edge 0/1 → 1/1；F 和 C 复验通过，G 已结束。类型、Lint、两文件格式、691 单测、双构建通过；原生和 Python 同报告 16。前端 958.16 kB 提示，EXE `6448581D…6F7F8B05` 未实跑。接[交接 D](../HANDOFF.md#d-下一步)从新清单续验。

## 历史 · 报告 17

- `main` `bc6d3bf` 领先 6，未推送。两份 UI 和 `preset-child` 随本单提交。C 提示的连发和失焦修前 1/3，修后含同 ID 窗口换图 4/4；类型、Lint、三文件格式通过。G 审查通过；F 的极值绘制问题已复现参数溢出，尚未实测浏览器像素。`3f-full-` 作废。后续步骤、验收与限制见[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 16

- `main` 接手 `7d8d3ec` 领先 5、未推送，14 个修改，无未跟踪项目文件。随本单合入复制背景、按实际父变换重排、保留自定义名、选图分页与来源失效保护，含相应测试。四套 77、全量 691、类型、Lint、14 文件格式、Rust fmt 和 24、Python 15 通过。未验本版 Edge 全量、双构建及 EXE。接[交接 D](../HANDOFF.md#d-下一步)。
- Windows，Node 24.18、pnpm.cmd、Cargo、Python 3.14，Pirten 两款聊天模型，未列并发上限。三名默认 general 同区隔离：G 事务、C 交互只读，F 仅 `.tools/3f-f16` 探针，主线独占正式文件、Edge、构建、交接与 Git。`.tools/3f-run.cjs` 仅在本机，按 Git 基线和用例 ID 去重。

## 历史 · 报告 15

- `main` `3e14711` 领先 4，未推送。本次补三项 `preset-child` 和文档，应用代码未变。Edge 5/5，类型与测试文件 ESLint 通过。数量变化前后预览、Esc 与一步提交已有像素证据。下一步按[交接 D](../HANDOFF.md#d-下一步)接审查及新清单，3F 未全量或构建。

## 历史 · 报告 14

- `main` 接手 `8c73918` 领先 3，未推送。报告 13 后已有 9 份修改和 3 份新文件，清单见[交接 B](../HANDOFF.md#b-已完成改动)，随本单提交。数量变化预览复用创建态保护，保留原编辑，按原背景框排版，进出重建画布。类型、Lint、12 文件格式、单测 14/14 和换图 Edge 2/2 通过，3F 未全量或构建。下一步及验收见[交接 D](../HANDOFF.md#d-下一步)。
- Windows，pnpm.cmd、Node 24.18、Python 3.14、Cargo 可用。Pirten 两款聊天模型，未列并发上限。三名默认 general 共用工作区，C 只读 UI、G 只读审查、F 只在 `.tools/3f-probe-f` 写临时探针，主线独占项目代码、Edge、文档及 Git。

## 历史 · 报告 13

- `main` `dc85604` 领先 2，未推送。F 解散 11/11，主线补未选父后 12/12，类型复验通过。解散单测随文档提交。下一批 `src/model.ts` 新合同未提交，等待命令实现。C 与 F 继续按文件隔离，分工与验收见[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 12

- `main` `5bc80b1` 后主线解散与三份测试随文档提交，未推送。F 独立解散测试待审，C/G 只读分析已收。主线 52 单测、Edge 三项、局部 ESLint 通过，下一步按[交接 D](../HANDOFF.md#d-下一步)复验类型、整合与改数量。未全量或构建。

## 历史 · 报告 11

- `main` 接手 `4390b9c`，干净、与本地远端跟踪分支一致，未推送。Windows，Node 24.18、pnpm.cmd、Cargo、Python 3.14，Pirten 两款聊天模型，未列并发上限。按文件隔离三名默认 general：F 只写解散单测，C/G 只读分析，主线统一集成。尚无业务改动或新测试结果。策略和验收见[交接 D](../HANDOFF.md#d-下一步)。

## 历史 · 报告 10

- `main` `f59dbc1` 领先 23，本次随交接提交余下文档，未推送。`69b7a45` 以后应用、依赖、原生和构建配置无变化，`023b8a6` 完成 3E 验收更新，`f59dbc1` 在 `tests/preset-interaction.spec.ts` 末尾追加两项。无在途开发和子任务。Windows，Node 24.18，pnpm.cmd、Cargo、Python 可用；Pirten 两款聊天模型，未公布并发上限。两名默认 general 共用工作区只读，F 独立复核前 229 项，G 复核 §7；主线执行余 114 项、补测、文档和提交。
- 本轮 3E 清单 343/343，新增专项另跑 2/2，验证窗口八柄逐次撤销、点选窗口外可见背景及透明对照。类型、全量 Lint、单文件格式通过。原 `.tools/3e-lock-` 清单冻结，未混入新增用例。659 单测、原生和双构建见报告 05。主 JS 945.42 kB 体积提示仍在，V3 桌面 EXE 未实跑。
- 3F 尚未开始。先按[交接 D](../HANDOFF.md#d-下一步)核定解散事务、版本和背景锁并写测试。验收要求保留图像姿态、素材、打码和层序，失败无历史，成功一步可逆且存档往返。3E 不再补跑。

## 历史 · 报告 09

- 2026-12-30，3E 验收通过。`main` `a461396` 领先 21，未推送。与 `69b7a45` 相比源码、测试及配置无差异，本批只提交文档。前端、原生、双构建沿用报告 05，本版 EXE 未实跑。
- `3e-lock-` 17 批 47 文件 343/343，`pixels/privacy/files/ui` 再过 65。无待补跑批次，F/G 已结束。先按[交接 D](../HANDOFF.md#d-下一步)补真实指针专项；3F 尚未动代码，继续保护预设删除与剪切。

## 历史 · 报告 08

- `main` `88e7651` 领先 20，未推送，仅文档在途。F 用 Python 独立检查前十一批 229 项及 258 个 Git 文件；G 核查 §7 未发现 3E 阻塞。八柄逐一测试目前为几何单测，窗口并集外点固定背景尚无单独交互验证。
- 主线 `crop` 22、`text` 27 全过，`masks` 中断无完整证据。余 65 项按[交接 D](../HANDOFF.md#d-下一步)接续。代码仍为 `69b7a45`；本版 EXE 未实跑。

## 历史 · 报告 07

- 2026-12-30，`main` `20efaa6` 领先 19，接手时干净，未推送。对照 `69b7a45` 仅文档变化。本次只补验收文档。`node .tools/3e-run.cjs check` 核入新增四批 104 项，共十一批 31 文件 229/343。余 114 项及本版 EXE 未实跑，接[交接 D](../HANDOFF.md#d-下一步)。
- Windows、Node 24.18、pnpm.cmd、Cargo、Python 3.14；Pirten 两款聊天模型，未列并发上限。两名默认 general 共用工作区只读：F 独立核对历史结果，G 复核 3E 范围。主线独占 Edge、文档和提交。

## 历史 · 报告 06

- `main` `69b7a45` 领先 18，干净未推送，之后仅文档。双构建与主线回归见报告 05。修后 `3e-lock-` 七批 125/343，接[交接 D](../HANDOFF.md#d-下一步)的导入导出与图层，勿再跑迁移恢复。未验证余 218 项及本版 EXE 实机交互。

## 历史 · 报告 05

- `main` `e5d5613` 后，随本检查点提交背景保护和测试共五文件及文档，未推送。F 仅写 `tests/preset-edit.test.ts`，主线审阅合入；G 只读复验已通过。解锁与恢复的约束见[决策](DECISIONS.md)。
- 修前锁定背景可替换，修后预设 Edge 36/36，659 单测、类型、Lint、格式、Rust fmt 和 24、Python 15、前端与桌面构建通过。EXE 未实跑，945.42 kB 提示仍在。新全量 36/343，下一步按[交接 D](../HANDOFF.md#d-下一步)续跑，待 343 项全部核入后验收。

## 历史 · 报告 04

- `main` 基线 `cba4c5c`；本次提交接回四源码、三测试及报告 112、01–04，不推送。两名 general 的 F/G 审查已收，G 的背景锁复现见[交接 D](../HANDOFF.md#d-下一步)。主线复验交互存档 18、其他预设和调色 21，累计 60/342。下一步先保护背景替换，变更业务后重新分批、复验并更新矩阵。尚未完成全量 Edge。

## 历史 · 报告 03

- `main` `cba4c5c` 领先 16。未提交四源码、三测试与交接文档，未推送。Windows、Node 24.18、pnpm.cmd、Cargo、Python，Pirten 两款聊天模型，工具未列并发上限。两名默认 general 共用工作区、只读隔离：F 独立执行编辑单测 22/22 并检查用例，G 审查打码；主线独占 Edge、整合及文档。
- 全量 Edge 21/342，详见[交接 D](../HANDOFF.md#d-下一步)。主线补测后类型、Lint、七文件格式和 656 单测通过；同源码 EXE 哈希与报告 02 一致，尚未实跑。待 342 项无重复通过并处理复核意见再验收。

## 历史 · 报告 02

- `main` `cba4c5c` 未推送。工作区保留恢复入口相关的四个源文件、三个预设测试文件和文档改动，均未提交；实际差异已在本次交接单记录。`PrivacyPanel` 复用 `showPresetRedactions`，预览创建态只改 `presetEdit`，应用/已保存编辑各进入一个事务；隐藏状态清除后保留锁定状态。
- 实测：预设相关 Vitest 6 文件 `127/127`；定向 Edge `17/17`；全量 Vitest `59` 文件 `656/656`；`pnpm.cmd typecheck`、`pnpm.cmd lint`、`pnpm.cmd build`；Rust fmt、Cargo `24/24`；Python `15/15`；Tauri `--no-bundle`。桌面 EXE 23,105,538 字节，SHA-256 `898648F410B01606D88F27CBFE8FF85EDE225F09163605B6497A3A7970E8B3D3`；前端构建主 JS 944.58 kB，仍有 >500 kB 体积提示。
- 当前未验证：完整 Edge 清单。完成前不宣称 3E 验收。
- 下一步：生成当前 Edge 清单，按 `node .tools/3e-run.cjs` 的新批次分批执行并用 `check` 核对；随后更新验收记录、矩阵、路线、进度、交接单并提交不推送。

## 历史 · 报告 110

- `main` 接手 `567222d`，领先 11，工作区两份变动、一份未跟踪的测试。`1eaeb64` 已提交 `store.step` 与 `preset-edit`，剩余交互、子图测试及 B/C 修复在途，未推送。Windows、Node 24.18、pnpm.cmd、Cargo、Python，Pirten 两款聊天模型，未公布并发上限。四名默认 general 按目录隔离，分工见[交接 B](../HANDOFF.md#b-已完成改动)。
- 按图片 ID 复原窗口，编辑与历史单测 28/28，相关四文件格式通过。Edge 三个修前失败已在 [TESTING](TESTING.md) 记录；接[交接 D](../HANDOFF.md#d-下一步)，不要重复修前检查。

## 历史 · 报告 109

- 2026-12-29，3E，`main`，`ef1e772` 接手领先 8；`40d8b50` 接 V3 归档、`writePolicy`、恢复和测试；`1ba3cc9` 画布、预设 UI 和事务验证。接手时所有源代码及测试已提交，未推送，本批补交文档 107–109。未进入 3F。
- Windows、Node 24.18、pnpm.cmd、Cargo、Python；Pirten 两款聊天模型，工具未列并发上限。四名默认 general 在同一工作区按文件隔离。B/C/G 只读画布、界面、状态存档，F 新增 `tests/preset-child.spec.ts`，主线修复、窄窗、集成、文档与验收。
- 本轮 `pnpm.cmd test --reporter=dot` 59 文件 653/653、相关 Prettier、Rust fmt 和离线 24、Python `-B` 15 通过。历史结果见下。接[交接 D](../HANDOFF.md#d-下一步)：独立复核和最小窗测试，修后 Edge 全量、前端和桌面构建均通过才验收。

## 早期记录 · 108 及以前

- 日期/阶段/分支：2026-12-29，3E 集成验证，`main`。
- 代码基线与现场：`ef1e772`，相对 `origin/main` 领先 8；工作区有 3E 未提交改动，未推送。新增报告 [108](../速读报告/2026-12-29-108-3E交互存档回归.md)。
- 已完成：画布预设控制、右栏创建/编辑/列表、V2/V3 写入策略、恢复接线、`prepareProject` 兼容参数保留；预览仍只存在 Zustand 临时状态，应用才进入项目历史。
- 关键决策：V2/V3 互换不复用旧文件写入资格；自动保存资格按 `archiveVersion` 和目标 `formatVersion` 判断；3F 前剪切/删除预设继续拒绝。
- 实测：`pnpm.cmd typecheck`、`pnpm.cmd lint`、预设相关 Vitest 53/53、3E Playwright `preset-interaction.spec.ts` + `preset-storage.spec.ts` 10/10 通过。测试辅助修正为 SVG 卡片定位和直接导入 `/src/core/store.ts`。前端构建、桌面构建、全量回归和真实 Edge 快速拼图尚未验证。
- 已知问题/未验证：B/C/G 只读审查尚未收齐；3E 现有定向交互、授权、恢复和 V3 写入证据完整，但当前不能宣称 3E 完成。未提交源代码与测试必须继续统一审阅。
- 下一步与验收标准：收齐只读审查并修复 blocker/major；复验窄窗、旧件权限和真实 Edge 交互；随后运行全量单测、`pnpm.cmd build`、必要的桌面构建验证，更新文档并提交。

- `main` `736ffa0` 未推送。创建以 `presetLayers` 在最高来源处合成，编辑按手势起点累计，撤销后按父层重新定位窗口。父级、历史、预算、复制、项目状态与预设几何 72 项及主线 ESLint 通过。B/C/F/E 在编，G 默认 general 独立只读审查；剩余未提交及类型复验见[交接](../HANDOFF.md)。

- `main` `b1e3a47` 领先 5，未推送，六份在途见[交接 B](../HANDOFF.md#b-已完成改动)。父级测试 19/19，`typecheck` 仅缺 store 预设接口；下一步及验收见交接 D。Windows、pnpm.cmd、Node、Cargo、Python 可用，Pirten 两款聊天模型，未列并发上限。按文件隔离四名默认 general：B 画布，C 属性/列表，F 事务单测，E 存档测试。主线负责 store、键盘、菜单、文件入口、集成和验收。

- `main` `818d548` 领先 3、干净未推送。`git diff --exit-code 7b311bb HEAD -- src src-tauri scripts tests package.json pnpm-lock.yaml playwright.config.ts` 无差异。Edge `pixels/privacy/files/ui` 后 324/324。3D 无待复跑项，3E 未动源码。两名只读 explore 已结束。下一步见[交接 D](../HANDOFF.md#d-下一步)。

- `main` `a0d04c8` 干净未推送。应用和测试同 `7b311bb`。`menu/masks/text` 补齐中断项，33 文件 259/324。3E 采用父级白名单、等比缩放后重投影，单选与多选同步禁旋转；尚无开发改动。下一步见[交接 D](../HANDOFF.md#d-下一步)。

- `main` 接手 `2b4affd` 领先本机 `origin/main` 一条、干净，未推送。核实 `7b311bb` 后仅文档。Windows、Node 24.18、pnpm.cmd、Cargo、Python，两款 Pirten 聊天模型，未公布并发上限。两名默认 explore 只读分别分析 3E 父变换和 UI/文件授权，主线做验收。补记三批 76，共 182/324。`context` 宿主中断，接[交接 D](../HANDOFF.md#d-下一步)。

- `main` `a13f738` 干净、未推送，应用与测试同 `7b311bb`。Tauri 默认优化构建通过，EXE `53F587AC…64B98DA4` 未实跑。`.tools/3d-7b311bb-` 的五批 16 文件 106/324，`recovery` 已用 `migrate`、`modes` 补齐。无在途代码。接[交接 D](../HANDOFF.md#d-下一步)，勿重跑双构建或旧 Windows 专项。

- `main` `7b311bb` 领先 91、提交后干净，未推送。`0b05bef` schema 共用 `fitPresetBackground`，F 极值 2/7 → 7/7、独立往返 432；`7b311bb` `composite/render/presetRender/canvas/engine/export/image` 在 JS 合成画板变换后才交给 Canvas。G 复验无阻塞。类型、全量 Lint、15 文件格式、600 单测、前端、Rust fmt 和 24、Python 15 通过。全量 Edge `.tools/3d-7b311bb-` 17/324，接[交接 D](../HANDOFF.md#d-下一步)及桌面构建。无在途分工。报告超过两位时按数值顺延。

- `main` 接手 `a676c8d` 领先 87，原唯一未跟踪的 `tests/preset-render.spec.ts` 与 `src/presetRender.ts` 已入 `2f7270c`，未推送。类型、两文件格式、ESLint 和 Edge 4/4。Windows，Node 24.18、pnpm.cmd、Cargo、Python；两款 Pirten 聊天模型，无公开并发上限。两名默认 general 按文件隔离：G 复核上轮探针及坐标，F 验背景极值、只可增 `tests/preset-background.test.ts`，主线负责业务、集成和验收。未跑本版全量及构建，接[交接 D](../HANDOFF.md#d-下一步)。

- `main` `65da91f` 未推送。主线 `presetRender`、`compositeSurface`、`render`、`canvas` 和 `preset-canvas.spec.ts`，D 仅 `export/selection` 与 `presetSelection.test`。两个 explore 建议背景独立求交、透明度整体施加，已采纳。默认 general 按文件隔离：F 尚未提交 `tests/preset-render.spec.ts`，G 只读及本机 `.tools/3d-g`。类型、格式、局部 ESLint、54+15 单测、Edge 2 通过。F 和主线 `.tools/3d-seam-repro` 3/4，接 [交接 D](../HANDOFF.md#d-下一步) 修小数接缝及全量构建。

- `main` `574d39f` 接手时领先 84、无未提交文件，应用 `092b9c2`、测试 `6bd2a2a` 后仅文档，未推送。3C 逐项复核结束，Edge 317/317，勿重跑。Windows / Node 24.18 / pnpm.cmd / Cargo / Python 3.14，Pirten 两款聊天模型，未公开并发上限。两个默认 explore 分别只读分析预览和导出；3D 尚无开发文件。下一步及验收见[交接](../HANDOFF.md)。

- `main` `489eef2` → `cbe8a36` 补交 91 → `2c575f4`，未推送。已审阅并集成上轮 A 的 `src/core/copyLayers.ts` 和 `src/core/copyPresets.test.ts`、F 的 `tests/preset-archive.test.ts`，两套 59/59，类型、局部 ESLint 和格式通过。旧工作区改动均已入库。桌面 `5e3c27f` 的四组 WebView2 见报告 73–79，无需重跑。
- 本轮 Windows、Node 24.18、pnpm.cmd、Cargo、Python；两款 Pirten 聊天模型，未公开并发上限。并行两名默认 general，按文件隔离：F `tests/preset-history.test.ts` 修前 6/8，主线 `6b55950` 升版合入同一事务，F 复验 8/8；G 只读复核，`092b9c2` 补数组空位和角度限制，G 复验通过。`6bd2a2a` 仅补背景 ±360°。3F 前禁剪切、删除预设。
- `main` `6bd2a2a`，业务源码 `092b9c2`，未推送，无在途开发改动。类型、Lint、八文件格式、584/584、前端构建、Rust fmt 和 24、Python 15、Tauri `-j 3` 通过，EXE `97F758FD…2ADDB61F` 未实跑。Edge `.tools/3c-94-presets.json` 21/317；`storage` 无完整证据不计。接余下 39 文件，勿重复迁移和预设。见 [交接 D](../HANDOFF.md#d-下一步)。
- `e61e106` 后主线 `f10c4fc` 的 `tests/preset-storage.spec.ts`：真实 Worker、IndexedDB、恢复拒绝与打开授权保护 3/3。仅模拟原生 IPC；类型、局部 ESLint 和格式通过。
- Windows，Node 24.18，pnpm.cmd 12.16.1，Cargo、Python、Edge。可用 general/explore、Pirten 两款聊天模型，无公开并发上限。默认模型，按文件隔离。本轮 G 只读复验 3A，F 容量探针后只写 `tests/preset-layouts.test.ts`。主线集成、像素、缩略图、文档及全套验收。
- 3A `a5f31d3`、`23071fd`、`6c4b885`、`69a8ad3` 和 `c39e680`。取整修前 9/12、Edge 0/1，修后两套 32/32、Edge 1/1、局部 Lint 和格式通过。G 复验描边 6、6、4 px 与原四项均通过。未接入 UI 或存档。
- 3B 上轮 C `src/core/presetCatalog.ts`、主线 `src/core/presetLayouts.ts`、F 布局单测、新增 `src/ui/PresetThumbnail.tsx` 和缩略图测试，补 `presetPartition.ts` 权重溢出和测试。22 张漏封面、78 张首项过窄均先红后绿，F/G 无阻塞。横竖方 270 款次和动态 6 组已看。类型、Lint、格式、494 单测、前端构建、Rust 24、Python 15 通过。
- `ee0abfc` 默认优化 Tauri 构建 `-j 3` 通过，EXE `321E616A…83926F14`，未实跑。`main` 接手 `0792609` 干净，`34dc937` 后仍仅文档，未推送。Edge `.tools/preset-final-` 五批 96 加四批 104 加五批 114，42 文件 314/314。与代码基线对照无差异。3A/3B 无待复跑项。
- 上轮两个 explore 分别只读分析 3C 版本与引用。主线 `schema/manifest/pack/budget` 接入按需 V3、单层所有权、全量重算；`prepareProject(bytes,'editor')` 在解码前拒绝 V3，普通项目沿用 V2。六套单测 81、预算 13，原迁移超时已在新版本完整复验通过。
