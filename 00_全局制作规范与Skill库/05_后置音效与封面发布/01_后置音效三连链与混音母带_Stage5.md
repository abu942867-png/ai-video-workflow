# 两阶段音画生产：先出无音效画面定稿，后置精配音效（SFX）指南

本工作流的默认制作顺序：**先彻底打磨并定稿全部画面、动效节奏与字幕，最后再统一精配音效（SFX）与终版混音**，避免在画面未定稿前反复重算音效时间点与无效渲染。

---

## 一、工程架构强制规范：`enableSfx` 显式开关

每个新建的 Remotion 工程必须在 `MainVideoProps` 与每个含音效的场景组件中透传 `enableSfx: boolean`：

```tsx
export interface MainVideoProps {
  timeline?: TimelineData;
  /** 阶段一审片默认 false（纯画面+人声，不铺 SFX）；画面定稿进入阶段二后改为 true */
  enableSfx?: boolean;
  bgmVolume?: number;
}
```

### 阶段一：画面与字幕审片版（`enableSfx = false`）
- **保留**：唯一的连续底层口播主人声轨（`volume={1.0}`，0.000ms 嘴型锁死）。
- **关闭**：所有转场、重击、打字、报错、扫光、胶片烧灼等 SFX 全部不挂载（`{enableSfx && <Sequence ...><Audio ... /></Sequence>}`）；BGM 默认也关闭（`bgmVolume = 0`）或仅在用户需要听节奏时开极低参考音量。
- **交付**：渲染无音效审片版 MP4，用户验收并提出画面/动效/字幕修订，全部改完确认定稿后再进入阶段二。

### 阶段二：后置音效精配与终版渲染（`enableSfx = true` / 终版母带 WAV 直封）
- 画面与时间轴彻底锁死后，按下方 **三大音效 Skill 串联流水线** 完成配乐与 SFX 母带制作，再通过 `render_incremental.mjs --mode final --audio "<终版母带.wav>"`（1.5s 无损封装）或 `enableSfx = true` 输出终版成片。

---

## 二、Stage 5 三大音效 Skill 串联流水线（先找素材 → 必要时合成 → 最后混音）

> **标准执行口令**：*“为这段视频设计音效，先找合适素材，必要时合成，最后完成混音。”*

| 顺序 | 必须调用的 Skill | 核心职责与实操入口 |
| :---: | :--- | :--- |
| **Step 1**<br>*先找合适素材* | **`sfx-sources`**<br>(`.agents/skills/sfx-sources/SKILL.md`) | 使用 `py .agents/skills/sfx-sources/scripts/sfx.py` 按 **`Pixabay → Freesound → Mixkit → Kenney`**（UI 音效直起 **Kenney**）检索并并发下载高评分 CC0 真实 Foley 拟音与章节配乐；查实录描述/许可证，测时长与能量包络后再入库。 |
| **Step 2**<br>*必要时合成* | **`procedural-audio`**<br>(`.agents/skills/procedural-audio/SKILL.md`) | 当现有免费图库找不到精准贴合帧拍、低频温润或特定情绪走势的音效（如丝绒 Whoosh、带精确 Sync Point 的 Riser、Sub Drop、沉稳重击 Impact、氛围铺底、定制 Stinger）时，使用 `.agents/skills/procedural-audio/scripts/audio_kit.py`（`doctor` → `find` → `probe` → 合成 → `check` + 频谱图验收）离线产出 48kHz/24-bit WAV。 |
| **Step 3**<br>*最后完成混音* | **`audio-mixing`**<br>(`.agents/skills/audio-mixing/SKILL.md`) | 使用 FFmpeg 48kHz/32-bit float 中间轨完成音量与声像平衡、人声/BGM 语境 EQ、温和压缩与人声侧链压低（`sidechaincompress`）、`amix=inputs=N:normalize=0` + `alimiter:level=0` + Two-Pass Linear `loudnorm`（`-16 LUFS / <= -1.2 dBTP`）导出 48kHz/24-bit 母带 WAV，并对解码后终版 MP4 复测 `ebur128` 与单声道兼容性。 |

---

## 三、实声 RMS 精准卡点方法

遇到连续口播中的重音切换（如三支柱依次高亮、金句重音、拆句停顿），严禁凭感觉估算秒数，使用 `ffmpeg` 解码单声道 PCM + Python 计算 20ms 窗口 RMS 能量包络，定位真实发声起点与静音谷值：

```powershell
# 提取单声道 16kHz PCM 用于精准时间轴分析
ffmpeg -y -i "02_原始素材与粗剪\<口播粗剪>.mp4" -ac 1 -ar 16000 -f s16le "$env:TEMP\voice.pcm" -loglevel error
```

---

## 四、音效听感红线与多轨混音规范（杜绝刺耳噪音与动态崩坏）

1. **禁止尖锐高频刺耳声（胡波极暖铁律）**：
   - 全片母带与单条 SFX 必须核查频谱高频占比（`> 3kHz`）：**严格控制在 `hf_ratio < 0.08`**（7 部标杆片实测均值 `0.005–0.040`）。
   - 真实 Foley 拟音（剪刀、撕纸、洗菜、油锅刺啦、马克笔划叉、钟表滴答等）优先通过 `sfx-sources` 下载高评分 CC0 实录，再经精准 onset 剪裁与温和低通收敛（`2.7–3.4kHz`）消除刺耳齿音/毛刺；胶片烧灼/扫光优先暖低频丝绒扫频（`hf_ratio < 0.02`）。
2. **四章节情绪递进配乐 + 选曲静默体检 + 开场情绪适配**：
   - 超过 2 分钟的科普片严禁单首暗黑循环从头放到尾，推荐按叙事设计 3–4 章节情绪弧线，并善用**同源无鼓版 → 爆点切有鼓升级版（Stem Escalation）**与**核心转折点 5–10s 断电/绝音反差谷（BGM 硬切骤降 `-24 dB`）**。
   - **开场 0–20 秒情绪必须贴合题材张力与沉稳人声（2026-12-16 复盘沉淀）**：聊职场危机、现实反讽、成长困惑类题材时，前 20 秒避免用过于轻快跳跃的马林巴/拨弦卡通循环铺底（易听成工具宣传短讯，冲淡现实张力并与平静的口播声线打架）；优先用克制低沉的氛围铺底或贴合视觉事件的真实拟音起势，等剧情进入轻松反转再切入明快音色。
   - **选曲前必做 2s 分段 RMS 体检**：下载的 CC0 音乐务必用脚本检测每 2 秒 RMS 能量，剪除原曲内部隐藏的静默休止黑洞（防止视频中段音乐无故断档），再做等功率交叉淡化衔接。
3. **克制音量分级与人声黄金通道（绝不压过主人声）**：
   - 主人声干声润色：`highpass 75Hz` + 轻减 `280Hz` 浑浊 `-1.5dB` + 轻提 `3.2kHz` 清晰度 `+1.2dB` + 温和 `2:1` 压缩；**绝对保持 0.000ms 单轨连续**。
   - BGM 总线雕塑：`highpass 55Hz` + 人声主频带 `2.2kHz` 温和挖槽 `-4.0dB` + `lowpass 4.0kHz` + **人声侧链压低（`sidechaincompress`，ratio `3.0`）**，确保各章节 **Voice 领先 BGM 稳定在 `+14.5 ~ +17.5 dB`**，结尾 `1.4–1.85s` 丝滑淡出至绝对静音。
   - SFX/Foley 分级：微轻 UI/气泡 `-21 ~ -18 dB`、翻纸/划笔/切镜 `-16 ~ -13.5 dB`、具象拟音/印章 `-13 ~ -10.5 dB`、核心重击/CRT 断电 `-10.5 ~ -8.2 dB`，并辅以细腻左右声像摆位（`pan -0.22 ~ +0.22`）。
4. **FFmpeg 母带定标两大硬红线（遵循 `audio-mixing`）**：
   - **`alimiter` 必须显式加 `:level=0`**：FFmpeg `alimiter` 默认开启自动增益补偿（`level=1`），漏写 `:level=0` 会把人声莫名拉高 `+5dB` 彻底破坏 Voice-to-BGM 平衡并导致削波！
   - **Two-Pass `loudnorm` 优先命中 `Linear` 纯净线性模式**：使用 48kHz / 32-bit float 中间轨，按 `amix=inputs=N:normalize=0` 求和并留足峰值余量，使 Pass 2 稳定命中 **`Normalization Type: Linear`**、目标 **`-16.0 LUFS`**、**`True Peak <= -1.2 dBTP`**，输出 48kHz / 24-bit WAV 母带；封装最终 MP4（AAC `256k / 48kHz`）后必须对**解码后的最终 MP4** 再跑一次 `ebur128` 与单声道相关性复检！
5. **减少重复导出**。保留锁画输入与人声源供复查，发布目录默认只放当前成片。改音效或混音力度时先核验再同名替换。需要试听不同混音时优先共用画面、切换音轨。保留工程依赖和用户要求的独立对照。
