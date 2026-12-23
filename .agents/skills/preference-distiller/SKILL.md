---
name: preference-distiller
description: >-
  Distill video editing feedback, aesthetic likes/dislikes, reusable workflows,
  and personal stories/opinions from conversations into both workspace Skills
  and an optional local Obsidian/knowledge-base corpus. Use whenever the user asks
  to summarize preferences, turn good video techniques into a Skill, log what
  worked or failed, review a completed editing round, or update their knowledge
  base so future AI sessions understand them better.
---

# 偏好复盘与双地沉淀 Skill（Preference Distiller）

将视频创作与日常沟通中的**正反馈（好做法）**、**负反馈（雷区）**、**待确认偏好**以及**个人经历/观点**，按清晰层级同步沉淀到**当前工作区**（以及可选的**本地个人知识库 / Obsidian**），实现“越剪越懂你、文档不膨胀”。

## 核心路径（按你的本机环境配置）

- **可选个人知识库根目录**：`<你的Obsidian或个人知识库路径（未配置则跳过，仅落盘到本工作区）>`
  - 若启用个人知识库，建议维护如下结构：
    - 总规则：`AGENTS.md`、`00_入口/AI先读.md`
    - 视频红线层：`03_项目与创作/视频制作沉淀/01_视频偏好与红线.md`
    - 视频方法层：`03_项目与创作/视频制作沉淀/02_已验证方法与Skill库.md`
    - 复盘中转日志：`03_项目与创作/视频制作沉淀/03_剪辑复盘与灵魂线索日志.md`
    - 跨项目案例：`02_回答偏好/认可与不认可案例.md`
- **本工作区 Skill 目录**：由当前工作区根目录解析 `.agents/skills/`，单期复盘简报可归档至 `.agents/skills/preference-distiller/references/`。
- **人读镜像**：工作区根目录下 `00_全局制作规范与Skill库/`，由同步脚本 `sync_global_docs.py` 生成。

---

## 执行流程（四步闭环）

### Step 1：先读现状与防覆盖检查
1. 若启用了个人知识库，先读取目标文件的 frontmatter；**若某文件或区块标注 `reviewed: true`，严禁覆盖改写**，只能在文末追加「更正/补充建议」等待本人合并。
2. 快速查看已有红线与方法文档，避免重复写入同一条款。

### Step 2：从对话中做“四分流”证据提炼
只提取**有用户明确原话或明确审片决策**的条目（不把“继续/行/沉默”当成强烈偏好），严格归入 4 类。用户说“先放过”时，分别记录本期是否继续修改、对画面的真实评价和仍不确定的原因。不得把交付、进入下一阶段或停止返修记成用户认可。

**记录范围。** 写清哪一期、哪个镜头、本人指出的问题、实际改法和改后评价。后续决定取代旧状态时标明先后。不能仅凭“沉淀一下”推定本人认可改法或要求跨期沿用。未评价的改法注明“效果待确认”。单期案例和候选做法不改变制作顺序、默认参数或验收条件。

1. **方法层（好做法 → Skill / 候选池）**
   - **升级/新建 Skill 条件**：该做法已被验证复用 **≥2 次**，或用户明确拍板“这个做成 Skill / 以后都用这招”。
     - 通用横屏制作流程/动效配方 → 优先补充进现有 `hubo-hybrid-video` 或对应专项 Skill；
     - 独立完整新能力 → 在 `.agents/skills/<lowercase-hyphen-name>/SKILL.md` 新建独立 Skill，并在 `.agents/skills/00_Skill中英文分类索引.md` 登记；
   - **单次好点子（未达升格条件）**：先写入候选方法池或单期复盘记录，避免 Skill 泛滥。

2. **红线层（不好/踩坑 → 偏好与雷区）**
   - 视频专属问题（节奏、字幕、动效、构图、转场、BGM、口播感）→ 记录：`日期 | 场景/镜头 | 用户原话 | 根因与红线 | 适用范围（通用视频 / 仅横屏风格 / 仅本期）`。
   - 跨项目通用的协作或判断标准 → 单独归档至通用协作偏好。

3. **偏好确认（画像提纯）**
   - 从正负反馈交叉处提炼 1–3 条“疑似长期偏好”，写入待确认候选。
   - 重复印证可建议转正。未经用户明确确认一律保留 `待确认`，单期手法不外推。

4. **观点与素材层（可选）**
   - 聊天或口播稿中提到的真实经历、创作理念、选题观点、高光金句 → 仅在用户明确要求时归档，注明日期与来源，不臆测未说事实。

### Step 3：向用户输出极简确认卡片（低阅读负担）
- 用**编号清单（每条 ≤ 2 句）**列出本次拟沉淀的内容与目标位置，让用户一句“全收”或“1、3 确认，2 只是本期特例”即可拍板。
- **免打扰模式**：如果用户已明确指示“不用问我，你直接整理写进去”，则直接执行 Step 4，但所有新偏好统一标为 `待确认`，并在回复最后用极简列表说明修改了哪几个文件，方便随时纠偏。

### Step 4：落盘、同步镜像与定期瘦身
1. 将确认通过的条目写入对应 Skill / 复盘记录（及已配置的可选个人知识库）。
2. 若改动了 `hubo-hybrid-video` 等全局规范源文档，运行 `python .agents/skills/hubo-hybrid-video/scripts/sync_global_docs.py` 保持 `00_全局制作规范与Skill库/` 人读镜像一致。
3. **定期提纯（防文档膨胀）**：每累计 **3–5 期**复盘时，主动提醒用户做一次 2 分钟瘦身：合并重复条款、把验证通过的候选转正、清理过时单期特例。
