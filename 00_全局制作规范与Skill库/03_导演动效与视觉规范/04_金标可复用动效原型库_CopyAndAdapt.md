# 历史金标原型 · 适用场景、接口和复审

**先判断这句口播需要哪种变化。** 观众要记住并列关系才考虑柱台，要核对一行原文才考虑追焦扫光。动作承担因果解释时，可只拿运镜、材质和卡点能力。[检索、安装与方法对比](./07_动效检索与复用指南.md)　·　[播放示例](../06_动效浏览器/index.html)

历史分数只描述当时的原型及其审片条件。本次参数化版、下列新文案小样和以后换材的成片都要按各自证据判断。不能直接继承分数或用户认可。

| 需要 | 示例与源码 | 历史底版 | 当前试播 | 先检查 |
|---|---|---|---|---|
| 从暗段转入章节 | [Blinds](../../.agents/skills/hubo-hybrid-video/templates/gallery/Blinds.tsx) · [SunlightBlindsChapterCard](../../.agents/skills/hubo-hybrid-video/templates/gold-archetypes/SunlightBlindsChapterCard.tsx) | 98.0 | 108f | 主标题落定时能否读清，光束是否盖字 |
| 2 到 4 个并列概念 | [Pillars](../../.agents/skills/hubo-hybrid-video/templates/gallery/Pillars.tsx) · [Revisit](../../.agents/skills/hubo-hybrid-video/templates/gallery/Revisit.tsx) · [ThreePillars](../../.agents/skills/hubo-hybrid-video/templates/gold-archetypes/Pillars3DFlipDirectory.tsx) | 94.5 | 177f / 69f | 焦点、背面字、柱脚和落定次序 |
| 观众要核对原文 | [News](../../.agents/skills/hubo-hybrid-video/templates/gallery/News.tsx) · [TiltedNewsScanHighlight](../../.agents/skills/hubo-hybrid-video/templates/gold-archetypes/TiltedNewsScanHighlight.tsx) | 96.5 | 153f | 扫光与标题重合，下摇能读到正文，边缘无硬切 |

## 换材与时钟

全库预览按 1920×1080、30fps 编排。每镜放入自己的 `Sequence`，传真实 `durationInFrames`。组件读相对该镜头的局部帧。`whip`、`highlightSweep`、`pan`、`reveal` 接收 `[起帧,止帧)` 数组或 `cue.range()` 对象。对齐方法见[口播到帧](../02_前期拆解与粗剪对齐/02_口播逐字到帧对齐规范_Stage1.md)。

### Blinds

- 换 `kicker`、`title`、`underlayEn`、`accentColor`、`paperSrc`。标题支持一到两行，可以用 `\n` 指定断行。`showEdgeMosaic` 控制边缘装饰，`reveal` 控制显影。
- “第二步”“第三步”有专用笔画。其余角标走通用显影，也可传 `kickerStrokes` 自定义。旧字段 `stepBadge/mainTitle/subTitle` 保留兼容。不要把另一组字的笔画套到新角标上。
- 试短标题、双行标题和自定义角标，检查笔画、纸纹、明暗切换和字幕底色。连续演示中不要为了换章中断真实动作。

### Pillars 与 Revisit

- `items` 每项至少写 `title`，可加 `color`、`kicker`、`heightOffsetPx`。保留原组件名 `Pillars3DFlipDirectory` 和旧数据格式。`theme` 支持 `cinema / paper / slate`。
- `mode="overview"` 总览，`mode="debut"` 首次引入，`mode="callback"` 在原位置回访。`fromIndex`、`focusIndex` 和 `focusOrder` 从 0 起。`focusFrames` 是移焦起点，按局部帧严格递增，个数与目标次序一致。`transitionFrames` 控制移动时长。
- 回到第三项可以从 `fromIndex={1}` 移到 `focusIndex={2}`。不用重放入场。换成两项、四项、倒序移焦再检查遮挡。用第一张画面能交代问题的开头，小心柱台起势的空档。
- 讲“压缩、传输、还原”时，与 [Relay](../../.agents/skills/hubo-hybrid-video/templates/gallery/Relay.tsx) 并排看。能说出上一步如何影响下一步，才算解释了因果。

### News

- 根据可核实的材料换 `breadcrumb`、`metaDate`、`headlinePrefix/Highlight/Suffix`、`bodyLead/Highlight/Tail`、`bodySecondParagraph` 和 `photoStrip`。完整字段以[示例调用](../../.agents/skills/hubo-hybrid-video/templates/gallery/News.tsx)为准。预览配图是示意稿，不能当新闻证据。
- 标题和正文按实际排版位置移焦。`accentGlowHex`、`accentMosaicHex` 调光色。推镜开始不晚于反白，反白结束再下摇。用 `highlightSweep={cue.range("要强调的词")}` 绑定本期口播，并同步改 `whip` 和 `pan`。字幕交全局轨时不传 `captions`。
- 试有图与无图、不同标题前缀和长正文，检查标题两端、关键词换行、停留时间以及画面边缘。没有需要观众亲自核实的原文时，可只取 `Brush` 或 `Spot`。

## 底层文件

| 位置 | 用途 |
|---|---|
| [motion.ts](../../.agents/skills/hubo-hybrid-video/templates/core-kit/motion.ts) 与 [cueTiming.ts](../../.agents/skills/hubo-hybrid-video/templates/core-kit/cueTiming.ts) | 基准画幅、缓动、种子随机数、时长和帧范围校验 |
| [OpticalStage](../../.agents/skills/hubo-hybrid-video/templates/core-kit/OpticalStage.tsx)、[FilmGrainOverlay](../../.agents/skills/hubo-hybrid-video/templates/core-kit/FilmGrainOverlay.tsx) | 明暗舞台、焦点交接、胶片颗粒。随附贴图放 `public/assets/` |
| [LiveHost](../../.agents/skills/hubo-hybrid-video/templates/core-kit/LiveHost.tsx)、[SubtitleOverlay](../../.agents/skills/hubo-hybrid-video/templates/core-kit/SubtitleOverlay.tsx) | 主人声时间轴、露脸窗口与字幕。按本期路径接入 |
| [ArchivalShoulderCard](../../.agents/skills/hubo-hybrid-video/templates/core-kit/ArchivalShoulderCard.tsx)、[ArchivalScreenBox](../../.agents/skills/hubo-hybrid-video/templates/core-kit/ArchivalScreenBox.tsx) | 口播贴片、真实视频画框 |
| [remotion.config.ts](../../.agents/skills/hubo-hybrid-video/templates/core-kit/remotion.config.ts) | 根目录配置示例，已有工程按需合并 |

## 原型扩库标准

1. 新机制先公布可播放的实验，写明能解释什么、何时失效。至少换一次题材或素材、一次时间安排。检查最短镜长、长文字和邻镜交接。保留换材前后的预览和实际调用。
2. 对标特定镜头的候选，用[独立审片规范](../01_总控与红线/02_独立盲审官规范_SKILL.md)模板 C。先看动态，再核原生动作页。只看概览不能签发逐帧结论。历史分数不能给新版本代签。
3. 取得 `GOLD APPROVED`（至少 93/100）且变体没有未解决的硬伤，再升入 `gold-archetypes/`，记录参考范围、版本、反馈与证据路径。原创实验不靠模仿相似度评级，可以持续留在 `motion-kit/` 供试用。
