# 大幕编码 10 条速查 · v3.2

写 `Act0X_*.tsx` 前只看本幕任务、校订词帧、邻镜与本页。库中示例是可修改的起点，保留导演已选的动作。

1. **按需复用基础件，先对本镜时间窗**
   - [按 ID 取用](./motion-library.md)，换本期道具、文案和落点。嵌套 `Sequence` 用 `cueForFrames(全片起帧, 全片止帧不含)`，向组件传局部帧。禁止把示例词表带入正片。
   - 浅纸舞台用 `<WarmPaperStage />`、暗房舞台用 `<DarkroomStage />`（均已内置 `-120px` 满出血，绝不露白边）；
   - 真人口播用 `<LiveHost />`（已锁定 `scale ≥ 1.12` 零暗角、零偏移）；
   - 口播双肩卡直接用 `<ArchivalShoulderCard />`（严禁手搓带灰顶栏/圆角 Tooltip 的网页弹窗！）；
   - 嵌入名场面/真实原片 MP4 直接用 `<ArchivalScreenBox />`（严禁用 AI 静图硬演假动效）；
   - 幕内文字交接用 `<CrossFocusSwap />`（防空档/残影重叠）。
2. **字幕底色极性必须同步声明（防浅底白字/暗底黑字）**
   - 只要本幕任意段落用了 `<WarmPaperStage />` / `<ArchivalScreenBox />` / `<SunlightBlindsChapterCard />` 等亮底，对应帧段的字幕配置必须显式标为 `surface: "light"`；暗房与口播标 `"dark"`。
3. **0 处 1 帧布尔硬跳（P22）**
   - 严禁 `const scale = isActive ? 1.1 : 0.9`、`blur(${isBlur ? 6 : 0}px)`！所有焦段、缩放、位移、透明切换一律用 `phaseProgress(frame, start, 10~16, EASE.expoOut)` 或 `spring()` 平滑过渡。
4. **单焦点与阅读呼吸拍（P32）**
   - 同一时刻全屏只有 `= 1` 个绝对主角焦点，辅助纵深与光影按需选择。对比要一眼看懂，开头 5 秒用主动作制造悬念；大幅运镜落位后必留 `0.7–1.2s` 沉稳呼吸拍；同区出新大字前，旧标题必须彻底归零（`opacity → 0`，禁止残字水印叠压）。
5. **安全边距与底部字幕净空（P13/P15）**
   - 四边安全距 `≥ 64px`（主标题 `≥ 80px`）；核心道具/文字底部留出 `≥ 150px` 字幕净空，绝不与底部字幕撞车；画面大字浓缩为 2–6 字，不复读字幕；中文观众视频清零无意义英文噪点。
6. **大幕边界 0 帧硬切 & 零非法闪屏（P25/P33）**
   - 大幕交界落 0 帧干净硬切，绝不跨大幕叠化；严禁插 `2–18f` 空黑过渡桥、1–3f 全屏白闪/灰泥 `difference` 爆闪、或跨极性/跨几何强塞亮白扫屏卡。
7. **真实素材与互异道具红线（P05/P30）**
   - 同一视觉数组（如 4 张样片/5 张拍立得）严禁重复填同一张图片路径；单张纯静图全屏硬撑严禁 `> 3.5s`；只引用 `public/` 下真实存在且经 `cutout_p30.py` 查边通过的文件。
8. **体积光严禁矩形硬边裁切（P30）**
   - 斜射光束/扫光严禁用固定窄 `div` + `linear-gradient` + `skewX`；必须使用全画幅 `AbsoluteFill` 径向渐变（画幅内自然归零）或 SVG `<feGaussianBlur stdDeviation="45~60" />`。
9. **主视觉画框屏占比 & 动态数字零跳动（P14/P23）**
   - 独立展示的主视觉宽银幕画框占屏 `≥ 75%`（不缩在 50% 小盒留脏灰边）；滚动数字必带 `fontVariantNumeric: "tabular-nums lining-nums"` + 固定宽度，单段平滑递增。
10. **编码收尾**
    - 在工程里跑 `npx tsc --noEmit`，从工作区根目录跑 `py -3.12 .agents/skills/hubo-hybrid-video/scripts/gate1_preflight.py --project "<本期>/remotion工程"`。抽关键帧并正常播放，核对邻镜、字幕与重音。近期重复的主视觉说明是否为刻意呼应。
