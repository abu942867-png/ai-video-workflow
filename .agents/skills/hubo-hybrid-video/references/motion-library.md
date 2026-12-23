# 动效检索与 Remotion 取用

**[打开动效浏览器](../../../../00_全局制作规范与Skill库/06_动效浏览器/index.html)**　·　[同一句，两种拍法](../../../../00_全局制作规范与Skill库/06_动效浏览器/index.html#compare)　·　[查参考片](../../../../00_全局制作规范与Skill库/06_动效浏览器/index.html#references)　·　[看使用记录](../../../../00_全局制作规范与Skill库/06_动效浏览器/index.html#history)

双击 `00_全局制作规范与Skill库/06_动效浏览器/index.html` 即可离线试播。先点右上角“同一句，两种拍法”。默认两版用相同的 177 帧讲“压缩、传输、还原”。`Relay` 直接折叠像素，`Press` 让读头数格子，用纸带把三组记录送到接收端。切换“目录与过程”可比较柱台移焦与像素折叠。也可从 A、B 下拉框任选两个示例，拖动下方进度条或前后移动一帧。需要直达某一项时，在本地页面链接后加 `#item/Press`，对比两项时加 `#compare/Relay/Press`。预览为无声示例，放入正片后按实际人声校时。

**播放中断时**，手册先尝试本地 MP4，再试 WebM。两种视频都无法播放时，用同一段渲染生成的 512×288 帧图按原来每秒 30 帧的时间轴播放。点“兼容播放”可以直接用帧图，仍可暂停、拖动和双片逐帧对照。手动选择后，在本页换镜继续沿用，点“切回视频”即可恢复。可用 `#frames/Citrus` 直接进入橙子示例的兼容模式。要看原预览分辨率，点“单独打开 MP4”。原片查阅仍依赖本机原视频。移动手册时保留同级 `media` 文件夹。

## 选法

1. **先写一句观众能复述的话。** “数据少了，怎么还能还原？”比“来个酷炫转场”更能指导选择。可按用途、层级、组件名或示例 ID 找。读“适用”和“不适用”，没有合适镜头就从本期物体的运动重新设计。
2. **只拿需要的部分。** 需要视线移动时只取运镜，需要强调证据时先试画笔，解释一段完整机制才用组合镜头。文字排版、坐标、动作顺序、速度、揭示方式分别决定。统一字幕、阅读习惯和响度，同时给具体题材留出自己的动作与材质。
3. **把新鲜感放在动作上。** 新片前五秒和最难懂的一句，各试一个已知办法与一个新办法。固定同一段人声、时长和要表达的事实。让观众看到不同的因果过程、空间变化或揭示顺序。换配色或贴图记为变体。当前页面的“新构思”是待制作的建议，标“新实验”的条目已有预览。
4. **看一遍再选。** 缩至 640×360、静音正常速度，记录第一眼注意哪里、看出了什么变化。开声音再看重音与读字时间。先选解释清楚的方案，再看哪个有记忆点、近期是否反复出现、单人能否完成。两版都没说清楚，就删掉干扰或换动作。局部修片和已经选定的画面不强制另做一版。

| 口播要解决的事 | 先看 | 不合适时怎么换 |
|---|---|---|
| 三个观点平行展开 | `Pillars` 移焦，`Revisit` 返回原位 | 有先后依赖时看 `Relay`，让同一物体连续改变 |
| 一排相邻同色的像素如何传过去 | `Relay` 追同一批像素，`Press` 追颜色与计数的纸带 | 先看哪一版能说明接收端如何复原，避免把记录数量当成字节压缩比 |
| 为什么轮子看起来反转 | `Wheel` 切换观察间隔 | 仅需表现逐格手感时取 `Steps` |
| 怎样从整体看见内部 | `Citrus` 切开后合拢 | 重点是尺度时取 `Portal` 或单独使用 `Rig` |
| 资料里哪句话重要 | `News` 追到原文 | 保留原画面只取 `Brush`、`Focus` 或 `Spot` |
| 数字为什么突然变大 | `Ticket` 逐项累加 | 只比较最终倍率时取 `Metrics` |
| 什么时候出现、什么时候收 | `Cues` 取逐字区间 | 实际卡点按[本期校订词表](./word-level-alignment.md)，保留读字气口 |

## 给制作助手的最短路径

以下 PowerShell 命令在横屏视频根目录执行。检索依赖 Python 3.12 和 Node。直接取用已有示例无需全量建库或重渲染。

```powershell
$S = ".agents/skills/hubo-hybrid-video/scripts"
$P = ".\本期\remotion工程"
py -3.12 "$S/motion_library.py" suggest "三个步骤，先压缩再传输最后还原" --current "本期"
py -3.12 "$S/motion_library.py" suggest "下一个章节" --recent Blinds
py -3.12 "$S/motion_library.py" suggest "回到刚才的第三个问题" --callback
py -3.12 "$S/motion_library.py" show Relay
py -3.12 "$S/motion_library.py" shots --source "招股书" --limit 3
```

`--current` 使用本期目录名。`--recent` 可重复传示例 ID 或具体主视觉名称。`--callback` 表示有意回访，保留原来位置和方向。需要机器读取时用 `suggest ... --json`。只交接命中的 ID、实际源帧、必要模块、替换项与验收办法。`shots` 返回对应取镜命令，详见[原生帧拆解](./reference-breakdown.md)。

### 在本期工程取用

```powershell
py -3.12 "$S/motion_library.py" install --project $P --id Relay --dry-run
py -3.12 "$S/motion_library.py" install --project $P --id Relay
```

可以重复 `--id`。选择已有 `package.json` 的 Remotion 工程或其单期目录。安装器会找出 TSX、模块、声明和贴图，先查完整批次的冲突。相同内容跳过，不同内容保留。`--prefix TryA` 把代码放入 `src/TryA/`。资产仍在 `public/assets/`，重名有差异时需另取文件名并同步改引用。不会修改已有入口、依赖版本、字幕或时间轴。

从 `src/scenes/` 挂载，镜头第 0 帧相对当前父级。下面是练习时长。进正片后编辑 `src/gallery/Relay.tsx`，把 `runs`、`beats` 和 `durationInFrames` 换成本期内容。只需某个能力时可直接导入相应模块。

```tsx
import { Sequence } from "remotion";
import { RelayExample } from "../gallery/Relay";

export const ExampleScene = () => (
  <Sequence from={0} durationInFrames={177}>
    <RelayExample />
  </Sequence>
);
```

**换成本期逐字时间。** 已有逐字表时，在示例文件中 `import { cueForFrames } from "../data/wordAt"`。用本镜相对全片的绝对帧窗取 `const cue = cueForFrames(start, endExclusive)`，向组件传 `beats={[cue.at("压缩"), cue.at("传输"), cue.at("还原")]}`。同词重复用 `occurrence` 指定。先核对三个时间点的间距是否容得下动作。缺词时回听，不沿用演示帧。`Cues` 代码里的 `300,384` 和“细节”也是示例。装好后在工程根目录跑 `npx tsc --noEmit` 并实际预览。

### 只试播或扩库

用一个单独的 Remotion 样例工程，避免占用正片入口。本机验证环境为 Remotion 4.0.549、React 18.3.1、Node 24。渲染需要该工程可解析的 `@remotion/bundler`、`@remotion/renderer` 和可用的无头浏览器。已有匹配的可执行文件时，给渲染命令加 `--browser-executable "<绝对路径>"`。

```powershell
$D = ".\独立样例工程"
py -3.12 "$S/motion_library.py" install --project $D --all --entry --demo-words
node "$S/motion_render.mjs" --project $D Pillars Relay Press
node "$S/motion_render.mjs" --project $D --stills Citrus
```

`--entry` 在 `src/gallery/preview.tsx` 注册独立合成。`--demo-words` 仅给空的独立预览工程。省略渲染 ID 会渲染已装全部示例。默认输出 `out/motion-preview/`，缩放 0.4。`--stills` 出检查帧。视频旁的 `*.render.json` 绑定入口、源码、素材和视频。输出过期时核实路径后加 `--overwrite`。想试另一套改动时可另建样例工程。发布预览需要标准路径与未修改的示例调用。

## 历史记录怎样影响推荐

- `scan` 用 TypeScript 语法树读取 `*/remotion工程/src/scenes/**/*.tsx` 的 JSX、直接函数调用与导入别名，包含 `RelayExample` 等示例包装组件。聚合同族组件并区分部分回访模式。记录调用位置、共同出现的组件、主要参数和工程。声明、注释和导入语句本身不计作调用。动态封装或其他目录可能漏记。
- 默认取最近编辑场景的三个项目，跳过名称含 Demo、小样或草稿的工程。修改时间只近似反映近期使用，复制工程或重新检出会改变顺序。可显式补充 `--recent`。仅组合镜头参与降权，整镜没有合适替代时仍可推荐，同时提示重复。底层能力、明确回访和直接按名查找可照用。
- 代码出现次数、审片问题、用户明确选择分开看。不从播放量、沉默、继续制作推断用户认可。来源与适用范围记在[本期迭代记录](./production-tools.md)。`scan` 只读单期工程，更新库内 `templates/gallery/usage.json`。单独复制库时保留快照，具备完整单期目录后再扫描。

## 增加一个可试播的动作

1. 把通用实现放入 [motion-kit](../templates/motion-kit/)，写一个 [gallery](../templates/gallery/) 下的 `<ID>.tsx`，导出 `<ID>Example`。按现有[目录](../templates/gallery/catalog.json)登记使用场景、参数、失效条件、素材和帧数。相对导入用明确模块路径，随附素材以 `"assets/文件名"` 字面量引用。不要引用旧工程的私有路径。
2. 有明确新用途才改 [routes.json](../templates/gallery/routes.json)。`classic` 是已知做法，`experiment` 指可播放的新实验，`invent` 只写尚未做出的构思，`test` 说明如何验证。`substitutes` 只放能完成同一任务的可替代 ID。原片依据取自 [reference_index.json](../../../../参考视频拆解/reference_index.json)，时间写相对该片首帧的秒数。
3. 在干净的样例工程按上面的方法安装、类型检查和渲染，再用长短词、不同素材与另一组时长试用。已有共享模块变化时，重渲所有受影响的示例。对标原型另走[复审条件](./gold-archetypes-catalog.md)。日常新实验不需要先获得历史原型等级。
4. 以下命令更新本地媒体和目录。`motion_publish.py` 在本机从同一渲染生成 H.264 MP4、VP9 WebM、WebP 帧图和 JPG 封面。发布某一项时附其 ID，省略 ID 需要全部 MP4 和渲染记录。更新历史并非每次改文档都要做。

```powershell
py -3.12 "$S/motion_publish.py" --project $D Pillars Relay Press
py -3.12 "$S/motion_library.py" scan
py -3.12 "$S/sync_global_docs.py"
py -3.12 "$S/sync_global_docs.py" --check
py -3.12 "$S/motion_library.py" check --deep
```

`scan` 需要本地 TypeScript，可加 `--typescript-project <工程目录>`。转码和深检需要 FFmpeg、ffprobe。`check --deep` 校验当前条目、导出、依赖、预览指纹、解码帧数及画幅。若只更新拆解索引，`motion_library.py build` 即可重建浏览器。以上技术检查不评价画面好坏。

修改试播页后，可以用 `py -3.12 "$S/motion_library.py" check --browser-executable "<chrome-headless-shell.exe 的完整路径>"` 做一次离线交互检查。它使用 Python Playwright 临时会话，验证播放中途解码失败的自动切换、兼容播放、取用命令、同步播放、快速拖动、窄屏和不同时长对照。复制动作在页面内模拟，不读写系统剪贴板。平时检索和双击试播无需安装 Playwright。
