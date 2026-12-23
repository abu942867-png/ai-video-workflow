# 逐字到帧精准对齐规范（Word-Level Frame Alignment）

本规范用于彻底消除 Remotion 动效与音效中的“手工猜秒数 / 按句估算偏移”问题，实现**每个字精确落在哪一帧**的确定性驱动。

---

## 一、核心原则（三条铁律）

1. **只对“锁定后的最终粗剪底轨”做逐字提取**
   - 严禁拿未去重、未剪气口的原始素材逐字表直接驱动 Remotion 动画。
   - 必须在 Stage 1 锁定唯一连续 `rough_cut.mp4`（或 `master_audio.mp3`）之后，立即运行 `scripts/word_align.mjs` 生成 `src/data/words.ts` 与 `src/data/wordAt.ts`。
   - 粗剪变动后，用新底轨重跑对齐，复核词号、校订表、字幕、露脸窗和分幕边界。依照[交接命令](../01_总控与红线/06_工具与交接.md)用 `--emit-corrected` 生成校订表并检查 wordAt.ts 导入。逐一验证关键词命中和音画落点。未命中时定位真实原声，不能沿用旧秒数。

2. **场景使用 `createSceneCue(sceneWindow)` 或 `cueForFrames(start, endExclusive)`**
   - Remotion 每个 `<Sequence from={sceneStartFrame}>` 内部 `useCurrentFrame()` 返回的是**相对本幕起点的局部帧号**（从 `0` 起算）。
   - 直接调用 `createSceneCue(TIMELINE.scenes.sXX)` 可自动完成两件事：
     - 把匹配范围严格限定在本幕时间窗内（防止全片多次出现同一高频词如“大模型”“AI”时匹配串台）；
     - 自动减去本幕起始帧，直接返回可与 `useCurrentFrame()` 对比的局部帧号。

   - 镜中镜用**全片绝对边界**。`cueForFrames(2940,3138)` 内查到全片 3020 帧时返回 80。父幕起帧只在布置 `Sequence` 时扣一次，子镜不要再次减去。`acts.json` 末帧含尾，转入该函数时需要加 1。
   - `cue.range()`、`edge: "end"` 的右端不含。`.at()` 用于动作起点，`.range()` 可直接传给扫光或显影。偏移后整段跑出本镜会报错。`fallbackSec` 只用于草稿占位，终审前要消除回退并回听。

3. **禁止盲猜句中秒数**
   - 所有依赖特定口播关键词触发的视觉锤、拉焦、弹窗、巨字砸入、音效落点，必须通过 `cue.at("关键词")` 或 `cue.range("关键词")` 绑定；仅纯美学呼吸/转场过渡点可保留相对秒数 `cue.sec(...)`。

---

## 二、一键运行命令（Windows / macOS / Linux 通用）

工具脚本位于本 Skill 目录下：`scripts/word_align.mjs`（纯 Node.js ≥ 18，零额外依赖）。

### 方式 A：直接从粗剪视频 / 音频一键生成（推荐）

自动用 `ffmpeg` 抽离轻量 16kHz 单声道音轨，并调用**火山引擎极速版（`volc.bigasr.auc_turbo`）**提取逐字时间码并缓存：

```bash
node "<SKILL_DIR>/scripts/word_align.mjs" \
  "<期数目录>/remotion工程/public/media/rough_cut.mp4" \
  --proj "<期数目录>/remotion工程" \
  --fps 30
```

- **API Key 自动查找顺序**（绝不打印密钥）：环境变量 `VOLCENGINE_API_KEY` → `--env-file` → `<hubo-hybrid-video>/.env` → `<ai-jian-koubo>/.env` → `.agents/skills/.env` → 项目 `.env`。
- **智能缓存**：默认缓存至 `<proj>/work/word_align/<文件名>.volcengine.json`。输入音视频未更新时重跑直接复用缓存不计费；更新粗剪后自动重新转录，或加 `--force` 强制刷新。

### 方式 B：从已有逐字 JSON 离线生成（零网络、零费用）

兼容 **火山引擎原始 JSON（`volcengine_v3_result.json`）**、**ai-jian-koubo 导出的 `subtitles_words.json`**、**Whisper / WhisperX JSON**、**ElevenLabs Scribe JSON**：

```bash
node "<SKILL_DIR>/scripts/word_align.mjs" \
  "<逐字文件.json>" \
  --proj "<期数目录>/remotion工程" \
  --fps 30
```

### 方式 C · 按工程实际导入查词

```powershell
$S = ".agents/skills/hubo-hybrid-video/scripts"
$Project = "<期数目录>/remotion工程"
py -3.12 "$S/production_context.py" --project $Project --emit-corrected
node "$S/word_align.mjs" --query "大表格" --proj $Project --after 10 --before 35
```

`--proj` 按 `wordAt.ts` 的导入选择原表或校订表。要对照原始识别，显式传 `--words "$Project/src/data/words.ts"`。CLI 和最新模板共用 `wordMatch.mjs`，按帧窗过滤，列出每次命中的秒数、帧号与上下文。`production_context.py --require` 检查的是校订文本的字面内容。

## 三、在 Remotion 场景中的标准写法

运行上述命令后，工程内会自动生成：
- `src/data/words.ts`（自动生成的逐字表与停顿表，**不要手改**）
- `src/data/wordAt.ts`、`wordMatch.mjs` 和 `wordMatch.d.mts`（对齐工具、查询逻辑与声明）。使用安装命令或 `word_align.mjs` 自动部署，已有自定义版本先比对再合并。
- `work/word_align/word_timeline_preview.md`（带帧号与静音停顿标注的速查表）

### 场景组件示例（替换手写秒数估算）

```tsx
import { TIMELINE } from "../data/timeline";
import { createSceneCue } from "../data/wordAt";

export const Scene01_ShockHook: React.FC = () => {
  const frame = useCurrentFrame();
  const cue = createSceneCue(TIMELINE.scenes.s01_hook);

  // 1. 单个关键词精确卡点（返回相对本幕起点的局部帧号）
  const fVideo = cue.at("视频");
  const fTable = cue.at("大表格");
  // 2. 提前 2 帧做弹性蓄力（Anticipation）
  const fBlind = cue.at("连看都没看过一眼", { offsetFrames: -2 });

  // 3. 获取词的起止区间（用于逐字扫光高亮、下划线随说话速度画出）
  const blindSpan = cue.range("连看都没看过一眼");
  const sweepProgress = interpolate(
    frame,
    [blindSpan.startFrame, blindSpan.endFrame],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // 4. 同一幕里同一个词出现两次时，用 occurrence 指定第几次（0=第1次, 1=第2次）
  const secondAI = cue.at("AI", { occurrence: 1 });

  // 5. 音轨后置 SFX 同步卡点：直接使用同一个 fBlind / blindSpan.startFrame，天然 0 漂移
  // ...
};
```

---

## 四、常见边界与避坑

1. **同音错字怎么处理？**
   - 复听后按原始词号填写 `word_corrections.json` 的 `from/to`，用 `--emit-corrected` 刷新并检查导入。只改文字，保留原表与时间戳。手工改过的辅助文件需核对差异。底轨改动后重新对齐并检查校订是否仍有效。
2. **中英数字互认**
   - `wordAt.ts` 内置基础中/阿数字标准化（例如 `"三百斤"` 与 `"300斤"`、`"五万"` 与 `"5万"` 可自动互相匹配），并忽略常见标点、空格和英文大小写。用完整数词最稳妥。转录把 `128` 记作 `12`、`8` 两条时，旧的独立词号锚点仍有效。同一条 `300` 不能截成 `30`。含混的“三百五”需按原声确认。
3. **重跑 `npm run typecheck` 验证**
   - 每次生成或更新 `words.ts` 后，在工程里运行 `npx tsc --noEmit`，并在渲染前用 `npx remotion still` 抽检关键卡点帧，确认画面确实精准落在字词发声瞬间。
4. **双主角长对比句分拍字幕建议（防提前 1.5s 剧透下一焦点）**
   - 编排 `subtitles.ts` 与 `.srt` 时，若单句口播内部包含前后两个视觉焦点反转（如 `"你吹几万亿参数 我吹几万张显卡"` 或 `"比谁家书房大 谁吃的米多"`），且停顿间隙 `≥ 120ms`，**优先按自然停顿拆成两条独立短字幕**分别对齐左右焦点，避免画面还在特写前一个主角时，底部字幕提前 1.5 秒剧透后一个主角。
