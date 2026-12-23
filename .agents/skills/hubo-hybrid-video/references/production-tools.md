# 工具与交接 · 在工作区根目录运行

## 口播锁定、交接与成本
```powershell
$H = ".agents/skills/hubo-hybrid-video/scripts"
$R = ".agents/skills/hubo-video-reviewer/scripts"
$P = "<主题>/remotion工程"
py "$H/production_context.py" --project $P --stage "粗剪锁定" --next "做前五秒" --emit-corrected
py "$H/production_context.py" --project $P --acts 3 --frames-only --require "被柱子挡住"
```

30 fps，`acts.json` 或 `src/data/acts.json` 的 endFrame 是含尾帧。没有分幕清单时传 `--acts-json`，否则只生成一个连续区间。校订时在 `src/data/word_corrections.json` 按原始词号填写 `{"279":{"from":"肚","to":"柱"}}`。`--emit-corrected` 另生成 `words.corrected.ts`。缺失或已知原版的 `wordAt.ts` 会自动接入校订表和 `wordMatch.mjs`，已有定制版本保留。确认其导入 `./words.corrected`，再用 `node "$H/word_align.mjs" --proj $P --query "关键词"` 核对实用词表。原始识别表保留，不借旧秒数掩盖未命中词。`--require` 可重复校验关键短语。变更粗剪后先重新对齐，再核实纠错表及下游时间。

`03_分镜规范与参考/production_state.json` 保存确认项、受影响帧、未解决问题、下一步和路径。默认每幕前后各取 30 帧，`brief.json` 使用左闭右开区间。编剧和对齐读取一份六列 `words.tsv`，仅需词号文字与帧号时改发四列 `frames.tsv`。不要同时发两份。校订或时间轴变更后复核旧决定。阶段改变时更新状态，禁用旧时间轴的通过记录。

`--log @本次实测.json` 按阶段向 `usage.jsonl` 追加输入、缓存输入、输出、模型、生成次数、送审秒数、渲染耗时、漏检和重复返修。未知填 null。按成片分钟和相近难度比较，区分模型实际费用、送审规模与文本估算。没有账单不预报总降幅。

## 查镜头与装动效

```powershell
py -3.12 "$H/motion_library.py" suggest "解释三个步骤" --current "<本期目录名>"
py -3.12 "$H/motion_library.py" shots --source "招股书" --limit 2
py -3.12 "$H/motion_library.py" install --id Relay --project $P --dry-run
```

[动效指南](./motion-library.md)有取用、重渲染和验证方法。交接只发选定 ID、本幕窗口、锚点短语、替换素材与失败条件。要追原片时附镜头 ID 和实际源帧范围。

## 每轮改片记录

主控在自查、盲评、用户意见或交付比较产生**实质决定**时，每个问题写一行。同一轮细调合并写，未通过就记录复查点。没有实质变化的渲染、工具报错重试和重复意见不记。沿用已有时间码、检查结果和留图，不额外调用模型复盘。只留可观察的依据、决定、实际结果与待办。未找到原因就写未知，区分机器提示、审片意见、用户决定与已验证结果。

- 正在生效的决定、保护范围、未解决项、下一步放 `production_state.json`。返修改变结论时更新现状，历史追加新记录。用同一问题编号的后缀串起改动，如 `A03-02-r2`。不把单期选择升为全局偏好。
- 本期 `03_分镜规范与参考/迭代记录.jsonl` 按轮追加，主控统一写入。接续先读 `--brief` 与用户新意见。有目标再按幕或关键词查最近 1–3 条。首次盲评隔离历史，复审只给待核问题编号、区间和验收条件。做全期复盘才按需展开历史。
- 新增示例的日期、编号和内容按当期填写。同用途修订使用固定路径。覆盖前将旧记录中的关键对照帧或报告放入 `proof`，移除会指向新画面的旧时间引用。已有独立留档可直接引用。先验证临时输出，再替换原文件并清理临时文件。可选 `before`、`after` 格式是 `["相对分镜目录的视频路径",片内秒数]`，`proof` 可指向静帧或报告。只有一版就只填一版，缺素材时保留文字。不要为了日志另存整条视频。

```powershell
$I = "$H/iteration_log.py"
py -B $I --project $P --brief
py -B $I --project $P --act 3 --find "图卡" --limit 2
# 用 @文件 传入本轮一条 JSON 或数组，也可直接追加一行 JSONL。两种方式只用一种。
py -B $I --project $P --add "@本轮决定.json"
# 交付或复盘需要时更新文字记录和本地对照页
py -B $I --project $P --build
```

```json
{"id":"A01-02-r2","date":"2026-12-12","round":"片头复审","act":"第1幕","at":"00:15.33","source":"独立复审与自查","title":"红牌晚了九帧","issue":"字幕准时，红牌晚九帧。","change":"移除重复的镜头偏移。","result":"回看导出，第459帧问号，第460帧红牌与字幕同时出现。"}
```

生成的 `迭代记录.md` 和 `迭代复盘.html` 给人阅读。AI 日常不整份读取，尤其避免加载含图片的 HTML。追加记录不改变送审范围，不算通过审片。

涉及主视觉取舍时可在同一行记录中增加 `motion`，不用为普通改字额外填表。例如 `"motion":{"card":"Relay","motif":"同物连续变形","role":"primary","verdict":"revision","scope":"仅本期开头的压缩演示"}`。`card` 可省略。`role` 分主视觉 `primary`、回访 `callback`、辅助 `support`。`verdict` 可取 `issue`、`revision`、`unconfirmed`。只有用户来源且 `quote` 能在本条问题、修改或结果里核实时才用 `selected` 或 `rejected`。查看[历史统计口径](./motion-library.md)。

## 预检和渲染
```powershell
py "$H/detect_aroll_cuts.py" "$P/public/media/rough_cut.mp4" --out "$P/../03_分镜规范与参考/cuts.json"
py "$H/gate1_preflight.py" --project $P --cuts-json "$P/../03_分镜规范与参考/cuts.json"
node "$H/render_incremental.mjs" --project $P --stills "<高危帧,交接帧>"
node "$H/render_incremental.mjs" --project $P --mode draft720 --out "../03_分镜规范与参考/内审.mp4"
```
先在工程目录做类型检查。以上命令接续前一节，交接脚本会创建分镜目录。中途截取的片段用 `--excerpt` 说明不检查全片片尾渐隐，仍需检查尾音和衔接。纯动画无口播可用 `--skip-media`。实际露脸范围无法从源码静态推断时提供 `src/data/host_windows.json` 数组，`startFrame/endFrame` 左闭右开。比较预期和实际覆盖，抽看高危帧、随机帧和接缝，回放完整动作。`draft720` 是 1440×810 预览。`--acts 3` 会连同依赖失效的其他幕一并刷新，先 `--dry-run` 看范围。动态素材显式列入 acts.json 每幕的 `assets`（相对 public），其他文件列入 `files`（相对工程）。缓存算法升级后首次重建，无法判断依赖时全量重渲。

## 审片与交付
```powershell
py "$R/deep_review_audit.py" "<草稿.mp4>" --project $P --mode blocks --genre tech --out "<本轮新目录>"
py "$R/deep_review_audit.py" "<更新后的全片.mp4>" --project $P --mode blocks --recheck-frames 1658-1720,1740-1755 --context-frames 90 --out "<复核目录>"
node "$H/render_incremental.mjs" --project $P --mode final --out "../01_成片与封面/无音效审片版.mp4"
```
复审示例含尾帧，交叉区间合并。用原片绝对时间码。`--only-acts` 给大范围修改。小样用 `--mode prototype`。小样有自己的独立工程与时间轴时补跑 `py "$H/qa_audit.py" "<小样.mp4>" --project $P --genre tech --excerpt --out "<小样体检目录>"`，报告保留实测真人比例，仍逐项检查字幕与露脸。带用户确认且媒体一致的 `--approved-ranges` 才可复用；缺证整段送审。先记录覆盖计划，再记录实际观看与裁决。跨幕变化复查相邻镜头，改变全片节奏或总线要通看或通听。规则细节看[审片](../../hubo-video-reviewer/SKILL.md)。
