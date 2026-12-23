# 视觉体系参考（多流派色板）与工程编码避坑手册

> **与总纲的衔接关系**：
> - 跨风格通用视觉原则、去 AI 味法则与按需配方路由，见 [motion-mastery-router.md](./01_动效总纲与外部引擎路由_Stage2.md)；
> - 33 条零冲突生产红线，见 [review-lessons-ledger.md](../01_总控与红线/03_永久生产红线台账_P01-P35.md)；
> - 本文档专供 **Stage 3 编码实现阶段** 查用：提供题材影调色板参考 + 14 条高频 Remotion/CSS/Canvas/WebGL2 编码避坑工程细节（已清理全部历史冲突条款）。

---

## 一、按题材选影调与配色（绝不把暗黑科技参数硬套全题材！）

| 题材大类 | 推荐主影调基调 | 实拍 B-roll 处理策略 | 强调色策略（每镜 ≤ 1 个） |
| :--- | :--- | :--- | :--- |
| **AI / 编程 / 硬核算力** | 暗房胶片黑 `#07080B` / 终端黑 `#0C0F14` + 周期性冰白/暖纸醒脑 | 允许适当压暗虚化（`dimOpacity 0.40–0.55`）+ 径向透镜模糊/移轴，代码/UI 居中霸权 | 薄荷青绿 `#4FD6C8` / 光学蓝 `#4C7CF0` / 警示酒红 `#8B1218` |
| **财经 / 商业 / 招股书** | 暗黑厚纸 `#131214` ↔ 粗糙棉纸米灰 `#E6E2D8` 高反差交替 | 实拍钞票/大楼/研报叠加克制 **CRT 细扫线 + 边缘径向模糊 + RGB 色散** 统合异源素材 | 暖钨丝金 `#D4A843` / 翠绿 `#2EE58B` / 猩红 `#C83232` |
| **美食 / 烟火 / 生活 / 人文非遗** | **暖光烟火实拍为主**（高鲜活度）+ 暖羊皮纸 `#EAE4D7` / 沉稳暖黑漆底穿插 | **严禁套用科技暗房重压暗去饱和！** 实拍食物/烟火须保持鲜亮油润与自然高光（`dimOpacity ≤ 0.25–0.32`, `saturate ≥ 1.0`），文字靠局部柔暗渐变托底而非压黑全屏 | 朱砂印泥红 `#BE3426` / 暖琥珀金 `#D8A24A` / 青瓷绿 `#4E7B6A` |
| **纸媒编辑部拼贴（可选）** | 冷灰粗纤维纸 `#E4E5E7` / 暖档案纸 `#EAE6DE` + 墨黑 `#0D0E12` | 古董铜版画/真实报刊斜扫 + 顶层 `Multiply` 光影压字 | 印泥红 `#C42B23` / 焦糖暖橙 `#D66B14` |

---

## 二、Stage 3 编码 14 条高频避坑手册（零冲突统一版）

### 1. 代码绘图能力红线（严禁 Canvas 手画具象实物）
- **正确边界**：代码/SVG/Canvas 只做 **① 精排版字效与光学滤镜、② 规范数据图表/UI 框/3D 柱台/极简拓扑矩阵、③ 克制光斑颗粒、④ 相机运镜与物理遮罩**；
- **严禁越界**：严禁写几百上千行 `ctx.arc / ctx.fillRect` 去硬画火焰、圆桌、菜肴、人物、建筑或满屏飞散色块压字；具象物理画面必须走真实 `.mp4` 实拍视频或高精静态摄影（且单张静图严禁硬撑 `> 3.5s`）。

### 2. 字幕零杂线、零逗号与绝对对比度
- **严禁 `WebkitTextStroke`**（Windows `Noto Sans SC` 可变字体笔画交叉处会爆蜘蛛网杂线），一律用纯外轮廓多层 `textShadow` + `filter: drop-shadow(...)`；
- **字号统一 `46–54px` @1080p**（无矩形底框），全片 `0` 个中英文逗号，同步输出一致的无逗号 `.srt`；
- **杜绝暗底黑字与 50/50 分屏脏字幕**：暗底用暖白字 `#F7F4EC`，浅纸底用墨黑字 `#1C1917`；**严禁在左黑右白 50/50 竖向分屏底部居中放裸字幕**（如遇分屏，底部 `14%` 必须铺一条全宽柔和暗过渡带或改上下构图）。

### 3. 反扁平 HTML 网页味、安全边距 ≥64px 与亮底局部托底
- **物理纸纹取代纯色 CSS 白板**：浅纸/暗纸严禁纯色 `backgroundColor` 直出，必须拷贝叠加本 Skill 公共材质资产 `.agents/skills/hubo-hybrid-video/assets/paper_fiber_warm_1920x1080.jpg`（暖冷压棉麻纸）或 `paper_dark_crease_1920x1080.jpg`（厚黑十字折痕纸）+ 四周暗角 + 轻度移轴/径向微虚化；
- **严禁低配网页组件**：① 禁一圈小 CSS 细红框盒围城充当“溢出”；② 禁干瘪细长黑灰 Tooltip 横条充当“双肩方卡”；③ 3D 多卡/柱台必具真实透视倾角 + **非焦点卡光学 `blur` 虚实分离** + 每卡文字 `≤ 2 层`（删掉多余编号与蚊子腿英文）；④ 数据对比禁 PowerPoint 细横条，主数字占画高 `≥ 30%–35%`；
- **边缘绝对安全距与零遮挡**：所有标题/角标距画幅四边强制 **`≥ 64px`（主标题 `≥ 80px`）** 严防顶边切字；在熊熊火焰或繁杂满桌菜肴上压大字时，用局部柔暗径向/线性渐变托底（绝不压黑整画面，亦不被火光冲糊）；做 3 帧闪光切入禁放 `6px` 实心白 `div` 横杠腰斩文字，漂浮方块与主字硬隔离，多列小字实测间距防粘连。

### 4. 严禁准静态死屏 & 严禁未出场元素灰影干等
- 任何非喘息纯文字/图表/卡片画面，禁止 `> 3.5s` 几乎无像素变化（避免 `interpolate` 在前 20% 帧就 `clamp` 死掉，剩下十几秒冻成死图！）；
- 未轮到口播的元素一律 `opacity: 0`（严禁 `opacity: 0.10–0.25` 提前摆灰影占位）；递增计数器严禁在铺垫句冻结于 `0`。

### 5. 动态递增数字 0.0px 零跳动
- 强制等宽平齐数字：`fontVariantNumeric: "tabular-nums lining-nums"` + `display: "inline-block"` + 固定 `width` + `textAlign: "right"` + `flexShrink: 0`（禁用带下沉基线的 Old-Style 衬线数字）；
- 邻接单位强制 `whiteSpace: "nowrap"`，上方主标题与数字区做绝对坐标/高度解耦，确保全程 `0.0px` 上下跳动，且递增曲线必须单段连续平滑。

### 6. 句首起音抢拍 `-2f ~ -3f` + 85% 干脆硬切
- 每幕用 `createSceneCue(TIMELINE.scenes.sXX).at("句首词", { offsetFrames: -2 })` 驱动切镜，绝不锚定句尾关键词导致慢半拍；
- 85%+ 跨镜采用干净 0f 硬切，严禁滥用全屏左滑/上滑/变焦双字串影等 PPT 转场；有 `easing` 的 `interpolate` 一律加 `extrapolateLeft/Right: "clamp"` 防越界回弹。

### 7. 真人口播构图、健康肤色、零裸露抽搐与亮墙禁浓黑暗角
- 底层只挂唯一连续 `from=0` 主人声轨；粗剪编码强制 `-bf 0 -g 15 -keyint_min 15 -sc_threshold 0 -fps_mode cfr`；
- **零裸露拼接抽搐**：开工前先跑 `scripts/detect_aroll_cuts.py` 导出全部粗剪切点时间戳，全屏露脸严格落在连续无切点单镜内（跨切点必须由全屏 B-roll/动效覆盖，或于切点精确帧做 `Δscale ≥ 12%` 刻意景别切镜，严禁同景别裸播粗剪切点导致人脸抽搐！）；
- **亮墙绝对禁止浓黑窄椭圆暗角**：严禁在亮/中明度背景墙上叠加 `radial-gradient(..., rgba(..., 0.40..0.72))` 造成脏黑发灰的廉价铁管/猫眼框！A-roll 暗角边缘透明度必须 `≤ 0.16`（推荐直接 `0` 暗角保留干净自然光），底部字幕护眼托底高度 `≤ 18%`、透明度 `≤ 0.35`；
- 严禁使用 HTML5 `<Video>`；常规用 `<OffthreadVideo trimBefore={sf} muted />`（Windows 含大体积 A-roll 推荐 `--concurrency 6`）；校色保护健康暖润肤色，微缩放 `1.05–1.14` 裁净角落杂物，弹侧边卡片前瞬间退回 `1.00×` 留白。

### 8. 纸条低频抖动 & 严禁可读区高频抖屏
- 严禁对可读文字、卡片、对比舞台施加 `12fps` 随机抖屏或高频颤动；纸条定格呼吸仅限低频 `Math.floor(frame / 8)`（`3.75Hz`，振幅 `≤ 0.9px`）。

### 9. 毛边投影、道具抠图三底硬查边与体积光零硬边（P30）
- 毛边/不规则透明元素投影加在外层容器 `filter: drop-shadow(...)`（禁 `boxShadow`，亦禁在带 `drop-shadow` 的父容器上设 `overflow: hidden` 裁成方框）；
- **浅色/白色/反光道具严禁“白物配白底”，统一调用公用脚本 `scripts/cutout_p30.py`**：调用 `image-generator` 生成瓷碗、白米、书柜、白纸条、金属/玻璃件时必须指定高反差纯平色度底（如 `#00D830` 纯绿幕、零桌面投影）；**一律运行 `py .agents/skills/hubo-hybrid-video/scripts/cutout_p30.py --mode green <in> -o <out.png>`** 完成连通前景 + `binary_fill_holes` + 广域 Despill + 最近内色替换（人像发丝杂边用 `--mode defringe`）；
- **入工程前强制三底 200% 查边检查点**：所有抠图 PNG 入库后必须运行 **`py .agents/skills/hubo-hybrid-video/scripts/cutout_p30.py --mode audit public/props/ -o all_props_cutout_audit.png`** 并用 `read_file` 逐个肉眼验净，0 锯齿啃边、0 漂浮碎渣、0 白边/绿边、0 内部穿孔方允许进入 Stage 3；
- **体积光/扫光严禁窄宽 `div` 硬切出两条边线**：严禁对固定窄宽 `<div>`（如 `width: 680`）同时套非 `90deg` 的 `linear-gradient` 与 `skewX`，否则必然在左右容器边缘硬切出两条生硬斜直线！电影级体积光必须用全画幅 `AbsoluteFill` 多层 `radial-gradient`（远在画幅内柔和归零）或大半径高斯羽化 SVG 光锥（`<feGaussianBlur stdDeviation="45~60" />` + `mixBlendMode: "screen"`）配合丁达尔浮尘动态提亮。

### 10. 公共物理资产复用（零慢速 SVG 噪点 + 零死平纸板）
- 逐帧现算 1080p SVG `feTurbulence` 拖慢渲染 50%+；直接拷贝本 Skill `assets/` 下 3 件开箱即用公用资产至工程 `public/assets/`：
  - `film_grain_256.png`：16mm 银盐动态颗粒（平铺 + 每 2 帧确定性 `backgroundPosition` 步进）；
  - `paper_fiber_warm_1920x1080.jpg`：博物馆冷压棉麻纸底（彻底消灭纯 CSS `#F5EFE4` 死白 PPT 味）；
  - `paper_dark_crease_1920x1080.jpg`：厚黑哑光十字折痕纸底（替代纯平 `#000` 暗黑图表/目录底）。

### 11. 增量渲染跨幕重叠联动 & 封装禁 `-shortest`
- 凡 `MainVideo.tsx` 配置了跨幕重叠过门（`inDur > 0`），重渲第 `N` 幕时必须联动重渲第 `N+1` 幕（`render_incremental.mjs` 已内置），杜绝交界 8 帧旧画闪跳；
- 阶段二 `-c:v copy` 封片严禁加 `-shortest` 截断尾帧，封片后必跑 `ffprobe` 校验精确总帧数。

### 12. Windows 环境工程铁律
- Python 一律使用 `py`（Python 3.12），不依赖 `python` 别名；
- OpenCV 不支持中文路径，统一用 `PIL.Image.open()` 转 `numpy`；
- 调用 Remotion 用 `node node_modules/@remotion/cli/remotion-cli.js` + 本地 `--browser-executable`；FFmpeg `concat_list.txt` 用同目录相对文件名；草稿缩放必须选使宽高为偶整数的比例（`0.75` / `0.5`，禁 `0.6667`）。

### 13. 导演级视觉剧场、迪士尼手感、零 1 帧硬跳与主视觉大画框（P21–P23）
- **真导演剧场 × AGY 道具 × 迪士尼 12 法则（严禁 CSS 正则作弊！）**：写任何定制动效前先加载 `disney-animation-rule-skill` 写出动作阶段表（预备→爆发→过冲→落定），用 **AGY 生图（`image-generator`）实体拟物道具/统一影调摄影 + 外部特种视觉 Skill** 撑起 3–4 段 10–25s 连贯视觉剧场，严禁用 CSS 圆圈公转、相同文案方框或无意义 `translate3d` 凑“复杂动效”；
- **零 1 帧硬跳假动效**：严禁用布尔三元表达式直接对 `scale`/`blur`/`translateY/Z`/`rotateX/Y`/`opacity` 做无插值切换（如 `isLit ? 1.09 : 0.93`、`isBlurred ? 5.8 : 0`），凡状态/焦段切换必须由 `progress(frame, switchF, 10~16, EASE.expoOut)` 或 `spring(...)` 连续插值；
- **主视觉画框屏占比 `≥ 75%`**：宽银幕主案例卡、证据主图须大胆放大至 `1740–1840px × 860–940px`（或直接满屏宽银幕裁切），严禁缩在 `1520×690`（仅 50% 面积）的小盒子里四周浪费 200px+ 脏灰虚化空边！

### 14. 纪实拼贴、WebGL2 胶片光学后处理与跨镜衔接 5 条硬避坑（P31–P33）
- **`multiply` 下画变色连续曲线严禁分段描边**：在 `globalCompositeOperation = "multiply"` 下绘制从墨黑过渡到猩红的手绘曲线时，**必须使用单条连续 `ctx.beginPath()` 折线 + `ctx.createLinearGradient(...)` 一笔描完**；严禁拆成 60 段独立 `lineCap="round"` 短线段逐段 `stroke()`，否则相邻圆头重叠处会被 `multiply` 叠黑出一串难看的黑珠斑点！
- **光学 RGB 色散以径向为主、严禁常驻全屏彩虹重影**：用 WebGL2 做电影镜头色散后处理时，中心 32% 视觉焦点区必须保持锐利，**稳态全局水平色散 `uHorizCA` 严格控制在 `≤ 0.0005`（约 `≤ 0.9px`）**；仅在重音砸字瞬间给 `5–6f` 指数衰减的短冲击波（`exp(-dt * 0.34)`），绝不可常驻 `2.5px+` 水平 RGB 分裂把小号副标题染成廉价剪映彩虹毛边。
- **真人照入纸融光 + 首帧即海报**：真人新闻照抠图合成进棉纸场景时，必须叠 `10–15%` 同源纸纹（`source-atop`）配轻度复古降饱和校色，消除数码闪光脸与旧纸两张皮感；开场 Frame 0 主体与主标即刻高可读在场（`alpha ≥ 0.85` + `10f` 短促稳落），禁前 3 帧发灰淡入。
- **剪报裁剪先核原图尺寸防半截断词**：从 `essay_page_top.png` 等高分辨率整页素材裁剪撕边剪报时，**必须先用脚本打印原图真实像素宽高（`im.size`）再算源框坐标**，严禁凭 1080p 心算导致标题被拦腰斩断（如 `Perplexity and Intelligence` 被错切成 `Perplexity and Inte`）；且手绘数据曲线的终点与右侧数字标注必须做几何避让、零穿插撞字。
- **WebGL2 独立渲染片段无缝回接 Remotion 工程（避免脱离全片大幕架构！）**：若使用 Playwright + WebGL2 光学 Shader 渲染单镜招牌原型，进入 Stage 3B 全片合编时，**导出纯画面无字幕 1080p MP4（`CRF 15–16`, `public/fx/actXX_hero_clean.mp4`）并在对应 `Act*.tsx` 中以 `<OffthreadVideo>` 嵌入**，字幕统一由 Remotion 顶层 `<SubtitleOverlay>` 渲染——既保证无色散锐利字幕与电影镜头光学，又 100% 兼容 `render_incremental.mjs` 增量大幕缓存与 `deep_review_audit.py --project` 结构遥测！
- **严禁强塞异形伪过渡镜（P33）**：跨深黑暗房卡片与黑框弯曲 CRT 鱼眼屏摄页（`fisheye-motion`）交界时，严禁硬塞一张纯平亮白全屏纸页做 Occlusion Wipe（曲率/明暗极性不匹配会让观众感觉突然多出一个突兀镜头）；跨异形接缝默认用 **0f 干脆硬切踩句首气口**；同平面内的弧线摇移与大光圈 Rack Focus 切焦则大力鼓励。
