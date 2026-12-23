# 制作细则 · 按步骤取用
## 单期工程
**单期独立目录**：每期视频独占根目录 `<主题名称>/`，内部只放该期素材、分镜 SRT、Remotion 工程与交付物：
   ```text
   <主题名称>/
   ├── 01_成片与封面/       # 当前成片 MP4、3:4/4:3/16:9 封面各一张、终版 SRT、标题与标签_发布文案.md
   ├── 02_原始素材与粗剪/   # 原始拍摄素材、口播粗剪 rough_cut.mp4、混音母带 WAV、定稿文案与逐字转录
   ├── 03_分镜规范与参考/   # 本期导演剧本、原型小样、审片盲审包与联系表
   ├── 04_历史备份/         # 仅留有独立用途或本人要求保留的版本
   └── remotion工程/        # 独立 Remotion 工程
   ```
## 参考片、口播与逐字时间轴
## 一、Stage 0（按需前置）：参考视频分层精拆与配方沉淀

1. 已有参考先查[镜头索引与取镜流程](./reference-breakdown.md)。新片跑 `ref_breakdown.py` 生成自动切点、2fps 总览、口播和声音候选。
2. 对想学的动作按原片 PTS 查连续帧，标起势、峰值与落定。滤镜、曲线、声音归因标明推断。一次取镜写下源帧区间和工程帧区间。
3. 通用规律入[导演路由](./motion-mastery-router.md)，具体组合归 `motion-recipes/01–05`。用同一机制在新题材上试一次，标明能复用的层级和容易失败的条件。

---

## 二、Stage 1：少碎刀粗剪与零漂移逐字底座锁定

1. **保完整意群、少切碎刀（根治后期“打地鼠”的源头！）**：
   - 配合 `ai-jian-koubo` 粗剪时，单人重复试读先按完整意思分组并复听整遍与可行的跨遍接法。按本期约定权重择优，质量相当时优先连续原声、再选后录。保留自然呼吸。可用自己的粗剪或按[扩展指南](../../../../docs/extensions.md)安装上游口播工具。
   - 产出 `rough_cut.mp4` 后必须按 60s 切分 MP3 用当前环境可用的音频工具 **全片真实听审**，裁净重复词并 100% 核清 ASR 同音错字，严禁直接信任 Whisper 文本；**未经用户明确要求，严禁擅自对原片人物做激进重调色损画质！**
2. **零漂移零闪烁编码底座（直接跑公用工具）**：
   - 运行 `py ".agents/skills/hubo-hybrid-video/scripts/rough_cut_zero_drift.py" --src "<原始粗剪.mp4>" --out-mp4 "public/media/rough_cut.mp4" --out-wav "public/media/master_voice.wav"`，自动锁定 **1600 采样/帧 @ 30fps / 48kHz（轨道等长，口型仍需动态核验）**、`-bf 0 -g 15` 零 B 帧 CFR 与 `27f` 结尾静音渐隐尾段；
   - 新工程按需取 `templates/core-kit/` 的口播、字幕、档案画框和基础运动。`remotion.config.ts` 在工程根目录合并，保留本地渲染配置。按[安装指南](./motion-library.md)带齐示例依赖和本地素材。
3. **粗剪切点图谱 + 唯一真源逐字表**：
   - 运行 `py .agents/skills/hubo-hybrid-video/scripts/detect_aroll_cuts.py "<rough_cut.mp4>"` 导出全部切点与连续无切点长段表；
   - 运行 `scripts/word_align.mjs` 生成 `src/data/words.ts` 与 `src/data/wordAt.ts`。详见 [word-level-alignment.md](./word-level-alignment.md)。

校订表及分幕材料见[执行命令](./production-tools.md)。首轮完整实听后，用同一份校订视图供字幕、检索、分镜和卡点引用。听到疑似口误先核对原声，不能直接用旧稿替换。变速、删句或换源后旧检查区间失效。

## 分镜与资产
每镜写明口播锚点、观众看懂什么、唯一主体、具体动作 `physical_action`、互异道具 `unique_props_required`、素材路径或来源、起止帧、前后衔接及跨幕呼应。没有必要的道具可填 0。按[开场标准](./opening.md)先做前 5 秒。真实演示、时代地域、官方标识先核真。查[导演路由](./motion-mastery-router.md)相应节与最多一两份配方，不翻归档。

长片按 P26 参考配比，依据实际时长和信息逻辑调整。安排连续表演和真人呼吸空间。独立 Gate 1 看概念和原片可行性，完整新片先让用户确认核心创意，再准备样片必要素材。用户直接指定先看片段时按指定范围做样片，不先铺全片。

| 资产层 | 负责什么镜头 | 采购 / 制作规范 |
| :--- | :--- | :--- |
| **Layer 1：真实原片 / 免版权动态 `.mp4`**<br>*(Wikimedia / 官方演示 / Pexels / Pixabay / Mixkit)* | **名场面真实原片**（优先度最高！嵌入 `<ArchivalScreenBox />`）、需要真实物理运动的火焰/街景/手部动作/自然空镜 | 必须逐条抽帧对照中文台词做 **100% 地域/年代/品类语义核验**；单条正片复用 `≤ 2` 次；按 P26 区分原片证据与纯切 |
| **Layer 2：真实 CC 新闻摄影 + 批量打包 AGY 实体拟物道具** | **① 真实新闻摄影三层夹心（P31，全片限 `1–2` 幕禁撞脸）**：优先取 Wikimedia Commons 真实人物现场照（短边 `≥1000px`、眼神同向焦点、禁呆板证件照）；<br>**② AGY 实体拟物道具（高反差绿幕 `#00D830` 零投影）**：定制物理静物道具 | **批量打包铁律**：严禁每张道具单开 1 个 `image-generator`！按类别按实际可用工具和并发容量批量制作（如“4 张写实主视觉”1 路、“6 件绿幕实心道具”1 路）一次出齐，统一胶片质感、布光与色温；统一用 `py .agents/skills/hubo-hybrid-video/scripts/cutout_p30.py`（`--mode green` / `--mode defringe` / `--mode audit`）三底查边验收；单张纯静图全屏直播严禁 `> 3.5s` |
| **Layer 3：外部特种视觉引擎 Skill + 公共物理材质库** | `fisheye-motion` / `colorize` / `threejs-earth-render` / `remotion-maps` / `remotion-3d-ticker` / `claude-typer` / `wechat-2d-render` 等 | 见 [motion-mastery-router.md](./motion-mastery-router.md) 第四部分路由表；新工程必拷 `assets/` 下 3 件公共物理材质（`film_grain_256.png`、`paper_fiber_warm_1920x1080.jpg`、`paper_dark_crease_1920x1080.jpg`） |

## 原型与铺片
全片通常做两段 8–12 秒动态原型，第一段含开头前 5 秒，另一段选理解风险最高处。如风险重合，验证最难的衔接。只做一幕时交完整指定范围，不加第二个无关样片。先做核心画面再批量制作高返工风险道具。

**两段各试两种讲法。** 用同一段口播、相同时长，先做低成本动态小样。一个用熟悉的办法，一个从题材本身产生新动作。比如讲压缩时比较三柱逐项移焦与像素真的被折叠、传输、展开。换颜色、换字、换贴图只算变体。候选按[取用指南](./motion-library.md)检索，遇到不适用的[历史原型](./gold-archetypes-catalog.md)可以跳过。

先静音缩小看一遍，再听原声核对重音。分别记录观众能复述什么、最记得哪个动作、是否抢了关键台词。局部修片、片内回访和用户已定的画面无需重新比稿。

- **片头先选、先精做。** 低成本小样用来选动作。两版都讲清楚时，优先选第一眼抓人、五秒后最想追问的版本。两版都平就换讲法。把最好的素材和更多精修时间给第一镜，按[开场标准](./opening.md)做出商业级动态精样，独立验收后再批量铺片。
- **难点先看理解。** 新做法看不懂就改因果或沿用清楚的版本。两版都讲清楚时优先近期没用过且能按时做好的动作。只精做选中的版本。

原创复杂运动按 `disney-animation-rule-skill` 排动作节拍，先看构图，再看动态。Gate 2 独立盲审一轮，有硬伤回原审查者复核一次。用户定调后锁住通过版本及帧区间。只复用有证据的相同帧，风格认可不等于所有镜头通过。

## 编码
锁住共享时间轴、校订字幕、声音母带和 `core-kit/`。优先使用一页[编码速查](./act-coder-cheatsheet.md)。复杂镜头再查[动效词汇](./motion-vocab.md)、[色板和避坑](./visual-system-and-pitfalls.md)。按叙事将正片划为独立大幕，只有互不影响的任务可并发，按运行时能力排队。子任务只收本幕所需材料。

   - 大幕参考时长为 `25–55s`，大幕交界强制落在 **0 帧干净硬切点**，`MainVideo.tsx` 挂唯一连续主人声轨（`enableSfx=false`），片尾强制 `0.8–1.2s` 柔和渐隐落幕并导出无逗号 `.srt`。

## 画面定稿之后
> **前置红线（P01）**：**仅在用户明确确认无音效画面与字幕 100% 定稿后启动本阶段！** 完整参数见 [audio-post-stage-guide.md](./audio-post-stage-guide.md)。

1. **Step 5.1 先找合适素材 — [`sfx-sources`](../../../../docs/extensions.md)**：按 `Pixabay → Freesound → Mixkit → Kenney` 检索下载高评分真实 Foley 与 CC0 配乐；CC0 配乐先做 2s RMS 体检剪除静默断层；所有真实 Foley 做精准 onset 裁切并低通收敛（`hf_ratio < 0.08`）。
2. **Step 5.2 必要时离线合成 — [`procedural-audio`](../../../../docs/extensions.md)**：找不到贴合帧拍的 Whoosh / Riser / Sub Drop / Impact 时，用 `audio_kit.py` 离线合成 48kHz/24-bit WAV。
3. **Step 5.3 最后完成广播级多轨混音与无损封装 — [`audio-mixing`](../../../../docs/extensions.md)**：FFmpeg 48kHz/32-bit float 混音（Voice 领先 BGM `+14.5 ~ +17.5 dB`、相邻 2s 禁双呼啸、`amix=inputs=N:normalize=0` + **`alimiter:level=0`** + Two-Pass `Linear` `loudnorm` `-16.0 LUFS / <= -1.2 dBTP`）→ 用 `render_incremental.mjs --mode final --audio "<终版母带.wav>" --out "../01_成片与封面/<主题>_最终成片.mp4"` **复制视频流、编码 AAC 封装终片**，并对解码后的最终 MP4 复测响度与总帧数。
复听转折点、尾音和拟音，核对全片总线与混音气质。终片视频流应与锁画版一致。

1. **Stage 6（三比例电影海报封面与双标题）** 按 [cover-and-copy-playbook.md](./cover-and-copy-playbook.md) 独立构图制作 `3:4`（`1200×1600`）、`4:3`（`1600×1200`）、`16:9`（`1920×1080`）各一张封面。发布文案写入 `01_成片与封面/标题与标签_发布文案.md`，标题共两条，逐字符核验一条 `≤ 30 字`、一条 `≤ 20 字`。所有供复制发布的文案一律纯文本输出，严禁使用反引号包裹。
2. 全局源文档修改后运行 `py .agents/skills/hubo-hybrid-video/scripts/sync_global_docs.py`，检查差异和链接。用明确文件清单隔离本期提交，禁止带入其他暂存项。
