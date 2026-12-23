# 给审片准备自己的对照片段

公开版只带审片工具和判断方法。用自己有权使用的参考片，先正常速度看一遍待审片，再找相同表达任务的片段对照。不要把静帧抽查写成动态观看。没有真实参照时照常查字幕、节奏、遮挡等问题，在报告写“未提供参考片，未验证实片风格对照”。

| 编号 | 参考片段可以怎样命名 | 重点看 |
| --- | --- | --- |
| 01 | `anchor_01_opening_hook.mp4` | 首帧看哪里，5 秒内发生什么，为何继续看 |
| 02 | `anchor_02_paper_metaphor.mp4` | 同一件道具怎样连续解释一段因果关系 |
| 03 | `anchor_03_3d_pillars_focus.mp4` | 多个物体之间如何用景深和惯性移交视线 |
| 04 | `anchor_04_data_dof_focus.mp4` | 表格里的关键数字能否一眼找到 |
| 05 | `anchor_05_host_tactile_props.mp4` | 真人和贴片的空间关系，口型及停顿 |
| 06 | `anchor_06_matchcut_climax.mp4` | 素材变换时焦点位置是否连续 |
| 07 | `anchor_07_rhythm_parallel.mp4` | 排比和停顿是否跟上声音重音 |

## 先试一组对照

以下命令从仓库根目录运行，使用两个内置教学示例练习取证。它们演示同一个原理，不能代替你为本期挑选的真实风格参照。

```bash
python .agents/skills/hubo-video-reviewer/scripts/ab_compare.py --ref "00_全局制作规范与Skill库/06_动效浏览器/media/Relay.mp4" --cand "00_全局制作规范与Skill库/06_动效浏览器/media/Press.mp4" --out "练习-审片" --name pixels
```

实际使用时将 `--ref` 和 `--cand` 换成自己的两个文件。可用 `--ref-range 10:15 --cand-range 0:5` 指定各自区间，时间单位为秒。记录实际观看区间、看到的问题、对观众的影响和复查方法。

要做本地常用标杆库，按表中名称将片段放入 `.agents/skills/hubo-video-reviewer/anchors/`。已有其他命名也可直接指定实际路径。历史脚本 `build_anchors.py` 带四条特定参考片的文件名与时间，换素材前先改其中选片条件和时间范围，生成会覆盖同名切片。
