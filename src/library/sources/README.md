# 内置素材续接记录

2026-12-30，基线 5e58324。只涉及素材库。总上限 **15,000 张**，包含 16 张原创，不含用户的本机包。当前共 2,973 张，剩余容量 12,027 张。优先挑选题材和构图有明显差异的作品。跳过换色、尺寸、相同像素、同款导出和近似款，不必填满。

## 十个来源

已发布文件全部在 [public/materials](../../../public/materials)。下表计数互斥。每个目录的 index.json 可以由 id 查到制作者、原始 URL、文件路径、许可、改动和分发条件。evidence 相对于该目录。素材库详情可展开查看。PNG 或项目不会自动替用户附加署名。

| 来源 | 收录 | 固定版本、证据和处理 |
| --- | ---: | --- |
| [Open Collage](https://github.com/gwengo/open-collage/tree/ae1dd97b5ba3b65698e7161f7416c996e3a731cb) | 183 | [逐图证明](../../../public/materials/collage/open-collage.txt)，透明 WebP。绿松石沿用 CC BY-SA 2.0，公有领域标记与 CC0 分列。 |
| [Kitbitz Assets](https://github.com/CaptExcellent/kits-library-assets/tree/c67532ddf21cef61827de203344282cc9c2cecae) | 410 | [许可](../../../public/materials/collage/kitbitz.txt)，保留独特插画，排除商标和重复导出。 |
| [Mega Doodles](https://github.com/MariaLetta/mega-doodles-pack/tree/4383d4323ddf11d79523ae9ee961ab5a08283d0d) | 120 | [CC BY-SA 4.0](../../../public/materials/doodles/mega/LICENSE.txt)，同款图案选一个 SVG。 |
| [Open Source Stickers](https://github.com/SaraVieira/open-source-stickers/tree/0d6915a1d56f6e683db8c0dd438c6603dd3b4cf7) | 10 | [分目录许可](../../../public/materials/doodles/gw/LICENSE.txt)，仅收录 GW 作者作品，排除非商用目录和大会标志。 |
| [OpenMoji](https://github.com/hfg-gmuend/openmoji/tree/f9fc506a3f913be9897ab0181d611d4c910a4104) | 1,777 | [图稿许可](../../../public/materials/emoji/om-color.txt)，[npm 17.0.0](https://registry.npmjs.org/openmoji/-/openmoji-17.0.0.tgz)，按 data/openmoji.json 对照 color/svg。跳过分肤色、黑白版、商标扩展及重复款。 |
| Free Digital Scrapbooking | 0 | [核验记录](sites/README.md)，禁止分享素材文件。 |
| Chipscat TAPED | 0 | [样本与完整版条款](sites/README.md)，禁止作为纹理包分享。 |
| Mistjar | 0 | [核验记录](sites/README.md)，不允许作为独立素材打包分发。 |
| [Iconify](https://iconify.design/) | 354 | [版本索引](iconify.json)，atelier 80 个版式和装饰、pixel 150 个像素贴纸、freehand 124 个手绘。With Icons 及 Streamline 的许可分别附在包内。 |
| [SVGMoji](https://github.com/svgmoji/svgmoji) 对应图源 | 103 | [Blobmoji](../../../public/materials/blob/SOURCE.txt) 24 张来自 3.2.0 指向的固定提交。另从 Iconify 2.2.574 取得 [Twemoji](../../../public/materials/emoji/twemoji.txt) 41 张、[Noto](../../../public/materials/emoji/noto.txt) 38 张。OpenMoji 已单列。 |

Emoji 共 1,880 张，按九类浏览。相同渲染只存一张，34 个额外编码保留为 aliases。中文检索采用 Unicode CLDR 49.1.0 的 cldr-annotations-full 和 cldr-annotations-derived-full，见 [Unicode 许可](../../../public/materials/emoji/UNICODE-LICENSE.txt)。部分素材要求署名、说明改动、同许可分享或保留版权声明，不能一概标成免署名。

## 后续模型从这里继续

1. 已取过完整的 [Iconify 2.2.574 发布包](https://registry.npmjs.org/@iconify/json/-/json-2.2.574.tgz)。同机可先查临时目录 PixelAssets/main/icons.tgz 及 package/json，临时文件可能被清理。发布包和 OpenMoji 均已比对 npm SHA-512。按 [iconify.json](iconify.json) 的 tarball、integrity 和 path 可恢复指定集合。无需把整个发布包加入项目。
2. 296 个集合中 265 个有关联许可文本或声明。evidence 指向本目录下的本地文件，sha256LF 按 LF 计算，retrievedFrom 标示取得位置。这些是候选证据，部分仅为通用 CC 文本或当前仓库版本。其余 31 个只有 referenceOnly，为 spdx-license-list 6.11.0 的五种标准文本，缺少具体作品授权。先查原作者对图稿的声明、版权行、NOTICE 和单项例外，再决定能否分发。不得拿 MIT 代码许可覆盖其他条款，例如 IconScout、Kubai 的实际授权需另查。三个受限站点仅在取得额外再分发授权后重新考虑。
3. 先按题材浏览候选缩略图。可补充稀缺纸品、可透空的边框、胶带和手写字，避免批量加入系统按钮、品牌标志或多种配色。核对清单的 source、原始路径、图像摘要和渲染像素。SVG 只作图片加载，禁外链和脚本，设置明确尺寸，长边最多 2,048。新建包要在 [collections.ts](../collections.ts) 登记，收藏 ID 以目录名和连字符开头。
4. 只为审查过的新增或修改文件更新 [reviewed.json](reviewed.json)。键相对 public/materials，SVG、TXT、JSON 按 UTF-8 LF 计算 SHA-256，位图按原始字节计算。勿覆盖其他文件的核验记录。[构建校验](../verifyCollections.ts) 检查目录、摘要、索引、授权、ID、重复来源和数量。未选素材及本目录的候选许可不进入桌面分发包。
5. 针对变更复查解码、透明区域、搜索、翻页、收藏与插入。当前桌面通过应用内的同源路径读取静态文件，浏览器开发模式需要本机 Vite 服务可达。未重新验证 Tauri 安装包。
