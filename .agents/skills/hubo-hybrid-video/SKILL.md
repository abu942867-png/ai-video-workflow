---
name: hubo-hybrid-video
description: Create, revise or finish horizontal knowledge videos with Remotion. Analyze reference videos by shot, compare motion ideas, install reusable components, protect the first five seconds and verified spoken timing, hand off only relevant evidence.
---

# 横屏科普制作入口 v3.2

**先确定本次交付范围。** 当前用户明确指定的画面和目标优先。导演以实听校订后的口播为准，忽略旧稿里未采纳的画面注释。本期素材与工程放独立主题目录，公共规则只维护在 `.agents/skills/`。单期状态在 `03_分镜规范与参考/production_state.json`。

接续用 `scripts/iteration_log.py --project <工程> --brief`。每轮实质改动后，主控[追加关键决定](./references/production-tools.md#每轮改片记录)。追溯时按幕查最近三条。

**同用途只留一份。** 成片、审片、封面和发布文案的相似修订写回原路径。临时输出通过检查后再替换，清掉临时文件。不同用途、用户点名留存的对照、原素材和工程依赖保留。用改动记录或少量对照帧追溯，避免每次微调都另存整片。

## 片头是全片第一优先级，前 5 秒单独验收

**把最多的创意尝试和精修时间留给第一镜。** 观众在这里划走，后面的好镜头就没有机会被看见。工期紧时先收正文的装饰性工作，保住片头的构思、素材和动态试做。

首帧就要有商业广告主视觉的精致度，一眼抓住人。前 5 秒用本题独有的动作演出反差，让人想追问下去。缩小静音正常播放一遍，再带声看完整开场。**只看得懂却不想继续看，片头就没过。** 两版都弱就换讲法，不能靠后文补分。按[开场判断与示例](./references/opening.md)单独验收。

## 只加载正在做的步骤

| 任务 | 取用及交付 |
| --- | --- |
| 拆解参考片、追溯某个动作 | [参考片拆解](./references/reference-breakdown.md)。查已有索引和实帧，再按需补采。区分实测切点、口播上下文和导演推断。 |
| 找动效、复用 Remotion、开发新动作 | [检索与取用](./references/motion-library.md) 或[本地试播](../../../00_全局制作规范与Skill库/06_动效浏览器/index.html)。先描述观众要看懂的变化，取最小一层。查不到合适的整镜就原创。 |
| 新开片、重剪、人声变速 | [前期与导演](./references/stage-production.md) 对应小节。少碎刀、保尾音、全片实听，锁定口播、字幕、逐字帧和露脸窗。粗剪变动需刷新所有受影响时间。 |
| 分镜与原型 | 剧本加“观众看懂什么”，先查原片可用性。对照口播判断拟用画面是否帮助理解这句话，必要时保留原镜头或换更贴切的场景。全片首样验证开头，第二样验证最难的概念或衔接。各用同一句口播比一个熟悉做法和一个改变动作因果的新做法，依据首遍理解、记忆点与近期重复选。定调后补齐其余道具。独立小样直接按授权范围交付。 |
| 编码、局部改画 | [每幕速查卡](./references/act-coder-cheatsheet.md) + 本幕任务、词帧表和邻镜。优先复用卡点、镜头和材质能力，按场景查配方。整镜只作候选，保留有意呼应。局部修改核对转场、共享素材及呼应镜头。 |
| 字幕 | 取对应原声、邻句、底图、字幕与 SRT。时序未变只查影响段，删口误归到重剪。 |
| 预检、复审、终版 | [执行命令](./references/production-tools.md) 与 [独立审片](../hubo-video-reviewer/SKILL.md)。首轮全覆盖。两轮后不追加审美意见，未修硬伤不可放行。 |
| 音乐或音效 | 用户确认画面与字幕后才进 [混音](./references/audio-post-stage-guide.md)。人声单轨，改总线复听全片，核对视频流与解码响度。 |
| 封面与发布 | 只读本期承诺、人像、事实与 [三比例封面规范](./references/cover-and-copy-playbook.md)。默认独立构图出 3 张，3:4、4:3、16:9 各一张。同一比例微调覆盖原文件。每期生成两个发布标题，一个在 30 字以内，一个在 20 字以内，交付前逐字符核对。 |
| 交接与复盘 | 更新状态及已知成本。按 [偏好复盘](../preference-distiller/SKILL.md) 分流。只提交本次范围，保留其他暂存项。 |

遇到具体争议按编号查[红线](./references/review-lessons-ledger.md)，查新参考才看[拆解](./references/reference-breakdown.md)。无需通读镜像、历史工程和逐镜归档。
