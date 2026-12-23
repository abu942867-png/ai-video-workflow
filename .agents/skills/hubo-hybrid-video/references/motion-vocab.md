# 统一动效词汇表（Motion Vocabulary × Remotion 引擎映射）

拆解、分镜和代码共用词条名称及参数。写清对象、方向、幅度、时长和落点，如 `Rack Focus(10f)`。未收录的动作先描述观众看见的因果关系，允许原创命名。字幕文件只放观众要读的内容。

## 一、可调用的 Remotion 组件

[浏览预览和取代码](./motion-library.md)。下表的模块与导出在同步时逐项检查。`motion-kit/`、`core-kit/`、`gold-archetypes/` 来自本 Skill 的 `templates/`，`wordAt.ts` 安装到工程 `src/data/`。帧数是样例，先按本片口播换算。

| 标准词条（拆解 & 分镜写法） | 视觉 / 运动特征 | 对应现有组件 / 函数 | 典型工程参数 |
|---|---|---|---|
| **Camera Rig / Parallax**（相机缓推与反向视差） | 全局镜头统一呼吸推镜，前后景按深度产生反向视差（**禁止图层各自匀速乱漂**） | `EditorialEngine.tsx` → `ContinuousCameraRig` | 默认 `1.00 → 1.05` 整镜缓推；口播 1080p 严格 `≤ 1.10–1.15` |
| **Optical Lens Layer**（全局光学统一层） | 16mm 动态有机颗粒 + 柔和暗角 + 轻高光溢出 + 0.5px 边缘色散 + SVG 滤镜定义 | `EditorialEngine.tsx` → `CinemaFilmOverlay` + `GlobalSvgFilters` | 全片根组件只挂一层，颗粒 `3–5%`，暗角 `~0.30–0.32` |
| **Editorial Paper Stage**（冷灰纸 / 展陈底场） | 冷灰粗纤维纸面、古董铜版画底纹或明亮美术馆展陈底场 | `EditorialEngine.tsx` → `ColdPaperStage` / `StudioGalleryStage` | 底色 `#E4E5E7` / `#EAE6DE`，带细微纸纹不留纯白空底 |
| **Rack Focus / Optical Reveal**（光学拉焦揭示） | 失焦模糊收束至锐利焦平面，配合景深压暗切换视线焦点 | `EditorialEngine.tsx` → `OpticalFocusReveal` | 焦距切换 `8–12f`，`blur(12px → 0px)` + `opacity` |
| **Dry Brush Wipe**（干枯毛笔飞白扫出） | 荧光黄/黑底干枯飞白笔刷沿路径扫出划重点 | `EditorialEngine.tsx` → `DryBrushStrip` / `EditorialMarker` | `clip-path` 自左向右 `6–10f`，外层用 `drop-shadow` 禁 `boxShadow` |
| **Paper Boil (3.75Hz)**（低频手工纸条定格） | 撕纸条/说明磁条沉稳低频微抖，有手工质感但不哆嗦晃眼 | `EditorialEngine.tsx` → `TornPaperScrap` + `editorialTokens.ts` → `quantizeBoil` / `posterBoil` | `Math.floor(frame / 8)`（3.75Hz），位移 `≤ 1.0px`，旋转 `≤ 0.22°` |
| **Stepped 12fps**（12fps 机械 / 走纸步进） | 离散定格步进，仅限穿孔纸带等非阅读机械装饰（**严禁用于可读文字或对比卡片**） | `editorialTokens.ts` → `quantize12fps` | `Math.floor(frame / 2.5)`（12fps on-twos） |
| **Chromatic / Halftone Giant Type**（色散 / 网点巨字） | 占画高 ≥25–40% 的窄体粗宋/粗黑巨字，带 RGB 光学色散或半调网点 | `EditorialEngine.tsx` → `ChromaticText` / `HalftoneGiantText` + `editorialTokens.ts` → `tallEditorialTitle` | 压窄 `scaleX(0.85–0.90)`，字距 `-2% ~ -4%`，**严禁 `WebkitTextStroke`** |
| **Ink Cross Slash**（墨迹/红笔斜划否定） | 红笔或浓墨斜向一笔划穿旧概念或报错条目 | `EditorialEngine.tsx` → `InkCrossSlash` | `6–8f` 快速划穿，配合后置干脆画笔音效 |
| **Spotlight Mask**（反色聚光灯遮罩） | 聚光圈或反色遮罩扫过画面揭示核心词/局部 | `EditorialEngine.tsx` → `InvertedSpotlightMask` | 随关键词区间 `cue.range(...)` 移动 |
| **Whip Pan Flash**（运动模糊甩镜转场） | 带水平动态模糊与短促光闪的段落切场（**全片克制 ≤4 次**） | `EditorialEngine.tsx` → `WhipPanFlash` | `4–6f` 极速过场，仅限大章节切换 |
| **Apple 3D Terminal Stage**（3D 真终端微距实演） | 20% Vox/Apple 级 3D 倾斜暗黑终端、零乱码代码、像素实机、毛玻璃拦截弹窗 | `AppleTerminalEngine.tsx` → `Apple3DStage` / `RealIDEWindow` / `AppleGlassAuthModal` / `RealPixelMiniGame` | `30fps` 精密丝滑，表达“有 Harness 的秩序与可控” |
| **Receipt / JSON Feed**（实体票据与真实 JSON 流） | 热敏小票逐行吐纸、真实结构化 JSON 反馈流 | `FeedbackPropsEngine.tsx` → `ThermalMeatReceipt` / `RealJsonTerminal` | 按口播字词节拍逐行亮起，高对比度高亮关键字段 |
| **Kinetic Polarity Mask**（滚字前景遮罩极性反转） | 滚动巨字底纹 + 前景单色剪影遮挡巨字 + 瞬时黑白绯红反转 + 水平动感模糊甩切四字格（《乔布斯 66.5–74s》） | `HuBoComplexMotion.tsx` → `KineticPolarityMaskStage` | 3 帧频闪反转，`feGaussianBlur` 横向甩镜 `28px→0` |
| **Parallax Whip Hero**（2.5D 多平面视差甩切） | 中景字/前景暗剪影多速视差横移 + 暖金圆印破纸扩张 + 横向动感模糊甩切（《未来员工 0–6s》） | `HuBoComplexMotion.tsx` → `ParallaxWhipHeroStage` | 背景 `90→-140px` / 前景 `460→-120px` + `34px→0` 甩切 |
| **Center Portal Invert**（黑点扩张暗房翻转） | 极简黑点生长成中央电影纵窗 + 横向扫字 + 纸底瞬转暗房 + 破窗爆发（《未来员工 223.8–229.8s》） | `HuBoComplexMotion.tsx` → `CenterPortalInvertStage` | `8px→480×620` 纵窗，`clipPath` 横扫 + 中心金句爆出 |
| **Luminous Node / Scroll Constellation**（空间轨迹运镜追踪→拉远全图） | 虚拟相机沿空间轨迹曲线依次追踪节点，随后急速拉远展露全景矩阵再失焦塌缩（载体须按题材原创，如科技题材用发光节点、人文美食用堪舆金墨长卷+名菜瓷盘印徽） | `HuBoComplexMotion.tsx` → `CulinaryScrollConstellationStage` | 相机 `1.56x` 沿曲线追踪 → `0.88x` 升空拉远 + 物理震桌波 |
| **Radial Gather 3D Matrix**（几何分合 3D 俯仰拉远） | 从孤立分散形态经光影反转与 3D 俯仰倾角平滑聚拢为旋转环形矩阵（载体按题材原创，如中餐分餐冷盘→红木旋转大圆桌+六双乌木筷共夹） | `HuBoComplexMotion.tsx` → `TableGatherChoreographyStage` | `rotateX(0→28°)` + 冷暖光场反转 + 旋转转盘与径向汇聚 |
| **Kinetic Explode + Dual Metrics**（震波爆裂聚拢双联巨柱） | 落槌同心声波环 + 单字三维爆裂飞散 12f 电磁锁死成行 + 5 帧硬拉焦切双联纵数据柱 | `HuBoComplexMotion.tsx` → `KineticExplodeMetricsStage` | 单字 `scale(2.8→1)` 聚拢 + `blur(16→0px)` 切 `256px` 巨数 |
| **Macro Tracking Scroll 3D**（3D 微距相机追随展开） | 深 3D 斜角载体 + `1.62x` 微距相机实时追随金箔/光晕笔锋 → 摆正拉远落章（文化题材用黑漆描金乌丝栏长卷+朱红国印，严禁套用聊天框） | `HuBoComplexMotion.tsx` → `ImperialScrollInscription3D` | `rotateX(22→7°) rotateY(-17→-4°)` 追随笔锋后 `1.62→0.98` 拉远落印 |
| **Precision-to-Organic Dial Morph**（机械刻度→有机天体日晷蜕变） | 冷调步进精密刻度游标平滑融变为 3D 倾斜旋转有机天体/节气日晷盘 | `HuBoComplexMotion.tsx` → `PrecisionVsSolarDialStage` | 机械游标卡位 → `blur` 融变 `rotateX(22°)` 旋转二十四节气盘 |
| **Word-Exact Cue**（逐字卡点） | 单幕或嵌套镜头的局部帧 | `wordAt.ts` → `createSceneCue` / `cueForFrames` | `.at("重音")` 或 `.range("重音")`，结束帧不含 |
| **Camera Keyframes**（多点运镜） | 始终追踪同一对象的推进、转向和停留 | `SpatialCameraRig.tsx` → `SpatialCameraRig` | `Rig`，关键帧位置、焦距和倾角按构图给出 |
| **Run Length**（连续同色折叠） | 同一排像素压缩后传输，再逐个展开 | `RunLengthRelay.tsx` → `RunLengthRelay` | `Relay`，`runs` 与三次 `beats` |
| **Scan and Print**（机械读写纸带） | 数连续同色、传递记录、逐格复原 | `RunLengthPress.tsx` → `RunLengthPress` | `Press`，`runs`、三次 `beats` 和 `headings` |
| **Cross Section**（剖面拆合） | 整颗水果分片后露出内部结构 | `CitrusStack.tsx` → `CitrusStack` | `Citrus`，`slices`、`open`、`close` |
| **Temporal Sampling**（时间采样） | 同一转轮由连续运动切到等间隔观察 | `ShutterWheel.tsx` → `ShutterWheel` | `Wheel`，`sampleEvery` 与 `switchFrame` |

---

## 二、标准动效词典（拆解 & 分镜统一用语）

### 1. 入场与退场（Entrances & Exits）

| 标准词条 | 中文名 | 视觉定义 | Remotion 帧驱动参考配方 | 避坑红线 |
|---|---|---|---|---|
| **Slam + Reveal** | 巨字/印章砸入 | 从大到小高速砸落并定死，带极短冲击感 | `scale(1.18 → 1.0)` + `opacity(0→1)`，`6–10f`，`expo-out`（可配 `1–2f` RGB 分离） | 不做廉价反复弹跳；砸完必须 **定格 ≥12 帧** 让观众读完 |
| **Clip-path Wipe** | 遮罩擦除揭示 | 用裁切矩形/笔刷遮罩沿单轴揭开元素 | `clipPath: inset(0 ${100 - p*100}% 0 0)`，`8–12f`，`cubic-out` | 比整体淡入更有印刷品实感 |
| **Slide + Fade** | 滑入显影 | 短行程位移配合渐显进入焦平面 | `translateY(36px → 0)` + `opacity(0→1)`，`8–12f`，`cubic-out` | 位移行程保持克制（`24–60px`），禁止飞越半个屏幕 |
| **Pop in** | 轻弹出现 | 小物件/徽标/红点带轻微过冲跳出 | `spring({ frame, fps, config: { damping: 14, stiffness: 220 } })` 驱动 `scale(0.65→1)` | 仅限小物件/Logo/印标，**严禁大块卡片和巨字乱弹** |
| **Optical Blur Reveal** | 失焦入焦揭示 | 从虚焦迅速收锐到清晰主体 | `filter: blur(${12*(1-p)}px)` + `scale(1.04→1)`，`8–12f` | 主体落定后必须归 `blur(0)` 绝对锐利 |
| **Exit Collapse / Out** | 干脆退场 | 旧主体在切换前先撤出，为新主体清场 | `in` 曲线 `5–8f` 快速滑出/压暗至 `0.35` 或清零 | 严禁所有信息堆叠停留在屏幕上变成 PPT |

### 2. 节奏与排序（Sequencing & Timing）

| 标准词条 | 中文名 | 视觉定义 | Remotion 帧驱动参考配方 |
|---|---|---|---|
| **Word Cue (`at` / `range`)** | 逐字卡点 | 动画严格绑定口播特定字词的精确帧号 | `const f = cue.at("关键词", { offsetFrames: -2 })` |
| **Stagger** | 逐项错峰 | 多个同级条目按固定帧间隔依次入场 | `delay = idx * 3` 或 `idx * 4`（30fps 下 3–5 帧/项） |
| **Speed Ramp** | 变速刹停 | 极速切入 + 极长尾丝滑刹停，制造高级重量感 | `ED_EASE` / `cubic-bezier(0.12, 1, 0.22, 1)` |
| **Hold / Beat** | 动-停-动定格 | 动作完成后留出静止读字窗口（≥12f），避免满屏乱晃 | 关键视觉锤落定后保持稳定，只保留极微弱相机呼吸 |
| **Lead / Anticipation** | 提前蓄力 | 视觉运动比口播重音早 1–2 帧起手，人眼体感最同步 | `cue.at("关键词", { offsetFrames: -2 })` |

### 3. 运镜与空间（Camera & Space）

| 标准词条 | 中文名 | 视觉定义 | Remotion 帧驱动参考配方 |
|---|---|---|---|
| **Slow Push-in** | 相机缓推 | 整镜默认呼吸感推镜 | `scale(1.00 → 1.05)` 整镜平滑推进（口播素材 `≤ 1.10–1.15`） |
| **Punch-in** | 情绪急推 | 强调反转/承诺时的短促快推（全片 `≤ 5` 次） | `scale(1.00 → 1.08)`，`6–8f`，`expo-out` |
| **Depth Parallax** | 前后景视差 | 前景剪影、中景巨字、后景纸纹按不同倍率位移 | 同一相机进度 `p` 驱动：后景 `+6px`、主体 `+14px`、前景 `-24px` |
| **3D Tilt / Paper Plane** | 3D 倾斜平面 | 纸面、终端或报刊在透视平面上俯冲/展开 | `perspective(1200px) rotateX(28deg) rotateY(-12deg)` |
| **Dive-in / Window Zoom** | 钻进窗口 | 相机推进并穿透屏幕/数字内腔直达下一场景 | 放大目标窗口并配合亮度/遮罩衔接下镜 |

### 4. 材质与帧率语义（Texture & Framerate Semantics）

| 标准词条 | 中文名 | 视觉定义 | Remotion 帧驱动参考配方 |
|---|---|---|---|
| **Boil (3.75Hz)** | 低频纸面呼吸 | 纸条/贴片沉稳低频抖动 | `Math.floor(frame / 8)`，位移 `≤1px`，角 `≤0.22°` |
| **On-Twos / 12fps** | 手工定格步进 | 模拟手绘/胶片/失控混乱质感 | `Math.floor(frame / 2.5)` |
| **30fps Precision** | 精密丝滑运动 | 表达现代终端、秩序、确定性控制 | 全帧率连续 `interpolate` / `spring` |
| **Typewriter / Stream** | 真实流式吐字 | 终端代码、JSON 或聊天窗口按真实字符步进输出 | `text.slice(0, Math.floor(p * text.length))` + 闪烁光标 |
| **Number Ticker** | 数字翻牌/滚动 | 核心指标、倒计时、金额随进度翻动落定（**强制 `tabular-nums lining-nums` + 固定宽度 + 邻接字 `nowrap` 防上下跳动**） | 按帧量化翻页或 `Math.round(interpolate(...))` |

### 5. 转场动机（Motivated Transitions）

| 标准词条 | 中文名 | 触发条件与写法 |
|---|---|---|
| **Hard Cut** | 干脆硬切 | 节奏紧凑的观点递进，直接卡在口播换气/重音首帧（最常用，不要滥用花哨转场） |
| **Occlusion Wipe** | 遮挡擦除 | 前景人物衣身、黑条或纸页贴镜头扫过全屏，顺势切出下镜 |
| **Match Cut / Shape Zoom** | 形状匹配吞屏 | 上镜圆形徽标、数字 `0` 或终端窗框放大吞没全屏，无缝接下镜同色底 |
| **Luma / Film Burn** | 曝光开光 / 胶片烧灼 | 章节开场或情绪落点，用短促暖白/胶片过曝衔接（配 `hf_ratio < 0.08` 暖扫频音效） |
| **Whip Pan** | 横向甩镜 | 大段落切换，`4–6f` 带运动模糊（全片 `≤ 4` 次，严禁当万能转场） |

---

## 三、写拆解与分镜时的速写示范

- ❌ 错误写法：`标题弹一下出来，然后背景慢慢动，接着黄条扫过去，最后甩一下切换`
- ✅ 标准写法：`Slow Push-in(1.00→1.05) + Depth Parallax(字+12px/人-24px)；f06 巨字 Slam + Reveal(8f, expo-out) → Hold(18f)；卡"沙箱" Dry Brush Wipe(8f, #F3EA24)；末 5f Occlusion Wipe 切下镜`
