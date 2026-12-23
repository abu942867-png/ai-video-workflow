# 参考片拆解与原帧取证 · Stage 0

**先问这一段要学什么。** 这里聚焦视听拆解，选题和评论分析可以单独做。研究画面如何引导注意、声音何时落下、动作如何用 Remotion 表达时走这里。需要复用时接[动效检索与取用](../03_导演动效与视觉规范/07_动效检索与复用指南.md)。

## 先查已有镜头

[打开动效浏览器](../06_动效浏览器/index.html#references) 查片名、镜号、口播或批注。点击原片定位后先正常速度看一次。网页定位用于找镜，量帧使用 `--shot` 的原生帧与 CSV。原片未随仓库分发时，仍能看索引和示例。以下命令从横屏视频根目录执行，脚本需要 Python 3.12、PyAV、Pillow、NumPy 及 FFmpeg / ffprobe。

```powershell
$S = ".agents/skills/hubo-hybrid-video/scripts"
py -3.12 "$S/motion_library.py" shots --source "AI跨领域学习方法论" --limit 3
$D = (Get-ChildItem -Directory -Path "参考视频拆解/AI跨领域学习方法论*_breakdown").FullName
py -3.12 "$S/reference_index.py" "$D" --shot 23
```

- 一镜有三套坐标。`source_frames` 按解码显示顺序从 0 起算，`pts` 保留媒体原始时间戳。`source_s = (pts - pts0) × time_base`。`project_frames` 对区间两端分别按目标帧率四舍五入。右端一律不含。短闪转到低帧率可能落在同一个工程帧，不能拿工程帧反推源片。
- 取镜结果位于 `frames_verified/<源片指纹前12位>@<起>-<止>/`。`originals/f_00001.jpg` 对应源帧 0，按原尺寸导出 JPEG。联系表格号和文件名对应 `sheet.frames.csv` 的 `source_frame0`。缓存缩略图 `shots/f0000000.jpg` 用零基源帧号。
- 例如《AI 跨领域学习方法论》复核第 23 镜为 `[1887,1997)`。60fps《招股书》自动第 10 镜 `[2001,2749)` 共 748 帧，在 30fps 工程映射到 `[1001,1375)`。不要把两种帧号混用，也不要把粗分的一整镜当成单次动作。
- `automatic` 表示场景变化算法的候选切点。`reviewed` 表示已有单独的复核表，具体边界类型和批注见 `kind/note`。一个长镜头仍可有多拍。`speech` 是与原切镜吻合的自动转录，重新分镜时相邻原段文字放在 `context`，需回听核实。

## 新片先看全片，再集中拆关键动作

把原视频放在 `参考视频拆解/<片名>_breakdown/videos/`。替换下面的片名和文件。`--transcript`、`--register-source` 可选。支持 SRT、逐字 JSON、火山、Whisper 和 Scribe。普通 `{text,start,end}` 数组的单位不确定时显式传 `--transcript-unit ms` 或 `s`。

```powershell
$D = "参考视频拆解/片名_breakdown"
$V = "$D/videos/片名.mp4"
py -3.12 "$S/ref_breakdown.py" "$V" --out "$D" --target-fps 30
py -3.12 "$S/ref_breakdown.py" "$V" --out "$D" --detail 12.5 18
py -3.12 "$S/ref_breakdown.py" "$V" --out "$D" --detail 12.5 18 --native
py -3.12 "$S/reference_index.py" "$D" --evidence
```

| 问题 | 查什么 | 能得出什么 |
|---|---|---|
| 全片怎样分段 | `meta.json`、`cuts.csv`、`shots/`、2fps `sheet*.jpg` | 时长、色板、自动切点、落定图、节奏趋势。遇到遮挡或无缝转场，额外标起势、峰值和落定。 |
| 动作到底几帧 | 10fps `--detail` 初筛，`--native` 或 `--shot` 查每张源帧 | 核对第一张发生变化的帧、峰值、第一张稳定帧与停留时长。保留 24、30、60fps 或变帧率片源的真实 PTS。 |
| 声音何时进入 | `audio_energy.png`、`audio_analysis.json`、`audio_timeline.csv` 与对应原声 | 新分析以第一张画面为零点，16ms 步长、32ms 窗口。RMS、频带、停顿谷与瞬态是候选证据。混音里推断的音效来源、换曲、听感需复听。 |
| 哪些结论可靠 | `<片名>.breakdown.md`、`shot_index.json` 与原片 | 实测时间和可见动作单列。缓动曲线、混合模式、镜头动机等反推结果标“推断”，附替代解释。 |

动作密集段查连续原帧，平稳段扫首尾与口播气口。需要单独拼 Remotion 静帧时用 `py -3.12 "$S/contact_sheet.py" "<静帧目录>" --cols 4 --width 480 --out "<输出.jpg>"`。视频模式用 `--video`、`--from`、`--to`、`--native`、`--originals`。单页默认 12 行。

## 修正切点与保护旧稿

首次拆解生成自动结果。重复跑整片，即使传了旧参数 `--force`，也只新增 `auto_runs/<时间戳>/`。换了片源内容则另建目录。旧报告、旧图、原切点不跟着重排。想只改现有切点，直接导出草稿。想比较另一阈值，用第二组命令。

```powershell
py -3.12 "$S/reference_index.py" "$D" --draft

py -3.12 "$S/ref_breakdown.py" "$V" --out "$D" --scene 0.15
$Run = (Get-ChildItem -LiteralPath "$D/auto_runs" -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
py -3.12 "$S/reference_index.py" "$D" --draft --candidate "$Run"
```

检查打印出的草稿路径，编辑 `start_frame0`、`end_frame0_exclusive`、`boundary_kind` 和 `note`，保留 `source_sha256`。再生成草稿会避开已有手改。确认范围连续、首帧为 0、末尾等于总帧数后，显式导入选定的那份。只更新有效切点，原自动表仍用于追溯口播和镜号。替换已生效的复核表时，旧表按内容指纹备份到 `review_history/`，可用同一个 `--review` 命令恢复。旧人工稿引用镜号时附当时的源帧范围。

```powershell
py -3.12 "$S/reference_index.py" "$D" --review "<上一步实际编辑的草稿.csv>" --evidence
py -3.12 "$S/reference_index.py" "$D" --check --evidence
py -3.12 "$S/motion_library.py" build
```

旧库迁移用 `reference_index.py --all --sheets`。切换工程帧率时加 `--target-fps <fps> --sheets`。补缩略图和核实帧时钟用 `--evidence`。`--all --check` 检查全部原片指纹、切点及索引，加 `--evidence` 实际解码，检查联系表和每镜图。旧切镜表尾部相差一帧时，索引按实解码帧数收尾并写明 `terminal_adjustment`，保留原表。

## 写出能复用的结论

1. **画面**　理清主体与前后景、遮挡、光影、运镜、可读性。在手机横屏大小看一次，指出是谁把视线从哪里带到了哪里。
2. **文字**　核对字形、叠色、投影、内外光、材质和装饰。写明画面字比字幕多传达了什么。
3. **声音**　实听重音与停顿。标明谁先触发动作，哪些动作故意无声。不要把混合音轨的高频比例直接当成单条音效的质检结论。
4. **动作**　能匹配时查[词汇与代码](../03_导演动效与视觉规范/03_统一动效词汇与组件映射_Stage3.md)。遇到库中没有的动作，用“什么物体、怎样运动、观众因此明白什么”写出新机制。给出一个失效场景、一种替换题材和一个可以验证的看样标准。
5. **去向**　通用原则更新[导演路由](../03_导演动效与视觉规范/01_动效总纲与外部引擎路由_Stage2.md)，具体做法归 `motion-recipes/01–05`，逐镜长表留在单片目录或 `archive/`。可运行的变体按[扩库流程](../03_导演动效与视觉规范/07_动效检索与复用指南.md)登记为实验，有完整证据后再升级。运行 `py -3.12 "$S/sync_global_docs.py"`。原视频、逐帧图与机器缓存留在本地，归档文本、索引、源码和自制预览。
