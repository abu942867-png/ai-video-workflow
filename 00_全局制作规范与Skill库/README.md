# 00｜全局制作规范与 Skill 统一知识库

**[打开动效浏览器](./06_动效浏览器/index.html)**　·　[直接比较两种拍法](./06_动效浏览器/index.html#compare)　·　[查代码与取用步骤](./03_导演动效与视觉规范/07_动效检索与复用指南.md)　·　[参考片逐镜索引](../参考视频拆解/reference_index.json)

双击 `06_动效浏览器/index.html`，输入“要让观众看懂什么”，先试播、并排比较，再复制代码或安装命令。想看原片可按口播和镜号跳转，原视频与逐帧图留在本机。先换讲法再换皮肤，片头和最难的一句都值得试两种动作。

执行以 `.agents/skills/` 为准。这里按制作阶段提供阅读版。先从[生产总纲](./01_总控与红线/01_全流程生产总纲_SKILL.md)选当前任务，配方按需看一两份，旧档只在追溯时打开。

### 01｜总控与红线（新开片必先看）
| 文档 | 核心职责 | 真相源 |
| :--- | :--- | :--- |
| [01_全流程生产总纲_SKILL.md](./01_总控与红线/01_全流程生产总纲_SKILL.md) | **制作入口 v3.2** · 按任务加载，前 5 秒优先，分幕交接 | `.agents/skills/hubo-hybrid-video/SKILL.md` |
| [02_独立盲审官规范_SKILL.md](./01_总控与红线/02_独立盲审官规范_SKILL.md) | **独立审片 v3.2** · 核实动态覆盖、原样区间复用、局部销项 | `.agents/skills/hubo-video-reviewer/SKILL.md` |
| [03_永久生产红线台账_P01-P35.md](./01_总控与红线/03_永久生产红线台账_P01-P35.md) | P01–P35 · 区分硬伤和导演参考，公开版省略私人复盘 | `hubo-hybrid-video/references/review-lessons-ledger.md` |
| [04_全部Agent_Skills分类总索引.md](./01_总控与红线/04_全部Agent_Skills分类总索引.md) | **3 个内置技能与 33 个可选扩展**：按核心生产 / 音效三连链 / 动效特效 / Remotion 分类速查 | `.agents/skills/00_Skill中英文分类索引.md` |
| [05_分阶段制作细则](./01_总控与红线/05_分阶段制作细则.md) | 粗剪、分镜、资产、原型、编码、声音和发布 | `references/stage-production.md` |
| [06_工具与交接](./01_总控与红线/06_工具与交接.md) | 校订视图、上下文、成本、预检及复审命令 | `references/production-tools.md` |
| [前五秒与关键对比](./03_导演动效与视觉规范/06_前五秒与关键对比.md) | 静音一遍能说出变化，带声能复述问题 | `references/opening.md` |

### 02｜前期拆解与粗剪对齐（Stage 0 – Stage 1）
| 文档 | 核心职责 | 真相源 |
| :--- | :--- | :--- |
| [01_参考视频视听拆解指南_Stage0.md](./02_前期拆解与粗剪对齐/01_参考视频视听拆解指南_Stage0.md) | `ref_breakdown.py` 声学量化 + 高光 原生逐帧精拆 + 实际时间戳、人工切点与工程帧映射 | `references/reference-breakdown.md` |
| [02_口播逐字到帧对齐规范_Stage1.md](./02_前期拆解与粗剪对齐/02_口播逐字到帧对齐规范_Stage1.md) | 少碎刀粗剪、`word_align.mjs` + `words.ts`/`wordAt.ts` 精确逐字到帧驱动 | `references/word-level-alignment.md` |

### 03｜导演动效与视觉规范（Stage 2 – Stage 3）
| 文档 / 目录 | 核心职责 | 真相源 |
| :--- | :--- | :--- |
| [01_动效总纲与外部引擎路由_Stage2.md](./03_导演动效与视觉规范/01_动效总纲与外部引擎路由_Stage2.md) | 通用视觉/剪辑原则、去 AI 味法则、配方路由 + **外部特种 Skill / AGY 道具生图 / 迪士尼 12 法则路由表** | `references/motion-mastery-router.md` |
| [02_视觉色板与编码避坑手册_Stage3.md](./03_导演动效与视觉规范/02_视觉色板与编码避坑手册_Stage3.md) | 多题材影调色板适配表（AI/财经/美食烟火/纸媒）+ 13 条工程编码避坑手册 | `references/visual-system-and-pitfalls.md` |
| [03_统一动效词汇与组件映射_Stage3.md](./03_导演动效与视觉规范/03_统一动效词汇与组件映射_Stage3.md) | 统一动效词条名与 Remotion 引擎组件速查 | `references/motion-vocab.md` |
| [04_金标可复用动效原型库_CopyAndAdapt.md](./03_导演动效与视觉规范/04_金标可复用动效原型库_CopyAndAdapt.md) | 三项历史原型的真实接口、换材测试与重审条件 | `references/gold-archetypes-catalog.md` |
| [05_大幕编码10条铁律速查卡_Stage3B.md](./03_导演动效与视觉规范/05_大幕编码10条铁律速查卡_Stage3B.md) | **一页纸编码子 Agent 专用速查卡**：替代灌入几十 KB 长文档，优先拦截可验证的低级错误 | `references/act-coder-cheatsheet.md` |
| [07_动效检索与复用指南](./03_导演动效与视觉规范/07_动效检索与复用指南.md) | 选讲法、查原片、按需安装、比较新动作与扩库 | `references/motion-library.md` |
| `动效分类配方库/` | 按需查阅 `01`–`05` 专项动效配方 + `archive/` 仅查档隔离舱 | `references/motion-recipes/` |

### 04｜盲审锚点与质检标准（Gate 1 – Gate 3）
| 文档 | 核心职责 | 真相源 |
| :--- | :--- | :--- |
| [01_审片参照配置_Gate1-3.md](./04_盲审锚点与质检标准/01_审片参照配置_Gate1-3.md) | 7 类对比镜头与本地配置方法，参考视频需自备 | `hubo-video-reviewer/anchors/ANCHOR_MANIFEST.md` |

### 05｜后置音效与封面发布（Stage 5 – Stage 6）
| 文档 / 目录 | 核心职责 | 真相源 |
| :--- | :--- | :--- |
| [01_后置音效三连链与混音母带_Stage5.md](./05_后置音效与封面发布/01_后置音效三连链与混音母带_Stage5.md) | 先画后声 + **`sfx-sources` 找素材 → `procedural-audio` 合成 → `audio-mixing` 混音**、`hf_ratio < 0.08`、`alimiter:level=0` 与 Linear `loudnorm` | `references/audio-post-stage-guide.md` |
| [三比例电影封面与双标题](./05_后置音效与封面发布/02_三比例电影封面与30字标题_Stage6.md) | 3:4、4:3、16:9 电影海报封面，发布标题一条 ≤30 字、一条 ≤20 字及标签规范 | `references/cover-and-copy-playbook.md` |
| `通用封面参考与人像底库/` | 可放自己的封面参考和透明人像 `cover_host_cinema.png` | 全局公用资产 |

### 06｜动效浏览器
- [本地浏览与比较](./06_动效浏览器/index.html) · [结构化目录](./06_动效浏览器/index.json) · [预览与源码指纹](./06_动效浏览器/previews.json)
- 浏览器和命令行共用检索规则。近期记录只帮助发现重复，有意呼应可保留。可播放、历史得分、本期认可分开记录。

---

## 同步与自检

从横屏视频根目录执行。加 `--check` 只检查差异和相对链接。同步只更新映射文件和浏览器索引，保留手工文件与媒体。

```powershell
py -3.12 ".agents\skills\hubo-hybrid-video\scripts\sync_global_docs.py"
```
