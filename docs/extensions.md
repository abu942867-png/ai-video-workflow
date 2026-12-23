# 给工作流添加技能

下载包自带制作、审片和偏好复盘。31 个动效的源码和试播媒体也在包里。下表四组均为可选项，和 Python 依赖、单期工程的 npm 依赖分别安装。只想看动效或渲染示例可直接跳过本页。

## 只装用得上的一组

在仓库根目录运行。Windows 可把 `python` 换成 `py -3.12`，macOS / Linux 可用 `python3`。

| 需求 | 命令 | 来源与固定版本 |
| --- | --- | --- |
| 从原始口播做转录、勾选删留、导出 FCPXML | `python install_skills.py speech` | [lcbuaaliu/ai-jian-koubo](https://github.com/lcbuaaliu/ai-jian-koubo/tree/e223b91ed82446182e52dc2806ee69d8bcab0485) · 1 个 |
| 找拟音、合成音效、混音 | `python install_skills.py audio` | [Charlo-O/sound 保留的 zjucat 版本](https://github.com/Charlo-O/sound/tree/11f673bfda422b27a4d467e38f72fc72d24724e8) · 3 个 |
| 鱼眼、地球飞线、聊天演示等专项效果 | `python install_skills.py motion` | [vibe-motion/skills](https://github.com/vibe-motion/skills/tree/f558ec411484b7b20893dff0a1d4408dd386044c) · 15 个 |
| 查询 Remotion 规则、字幕、导出和 Studio 用法 | `python install_skills.py remotion` | [remotion-dev/skills](https://github.com/remotion-dev/skills/tree/a3f4098a2afd0e13f6a6f8c8760e275f75457ea9) · 14 个 |

`python install_skills.py --list` 检查本地数量。`python install_skills.py speech audio` 可装两组，`python install_skills.py all` 装齐四组。首次需要访问 GitHub 的 codeload.github.com。安装器只解压文件到 `.agents/skills/`，跳过已有技能，不运行第三方脚本。安装后重新加载工作区，或直接让助手读对应目录里的 `SKILL.md`。实际操作仍需该扩展要求的软件、素材和账户。

网络不通时可以从上表链接手动下载对应版本。口播仓库的根目录复制为 `.agents/skills/ai-jian-koubo/`，音频与动效取仓库根目录下对应文件夹，Remotion 取上游 `skills/` 下的文件夹。[完整目录名](../.agents/skills/00_Skill中英文分类索引.md)可用于核对。检查每个入口恰好是 `.agents/skills/名称/SKILL.md`。音频扩展采用上游历史快照，部分说明中的 `.claude/skills/` 应对应本项目的 `.agents/skills/`。

## 口播和密钥

**可以只在本地处理。** 已有粗剪和逐字 JSON 时，直接走[词帧示例](../examples/README.md)。只有句级 SRT 时可以先排字幕，逐词卡点仍需带起止时间的词表。没有词表时请助手把不确定的时间标出来。

**需要云转录时**，先在[火山引擎语音控制台](https://console.volcengine.com/speech/new/overview)确认服务权限和价格。把 [.env.example](../.env.example) 复制成仓库根目录的 `.env`，用本地编辑器填 `VOLCENGINE_API_KEY`，不要把值贴进聊天、截图或 Issue。传入音视频给 `word_align.mjs` 时，在没有可用缓存的情况下会提取音频并发送给服务商。传入本地逐字 JSON 则无需调用服务。

`ai-jian-koubo` 为独立工具，使用进程环境变量 `VOLCENGINE_API_KEY` 或它自己的 `.agents/skills/ai-jian-koubo/.env`。两边都用时，可只配置进程环境变量。该工具有 Bash 脚本，在 Windows 上需可用的 Bash 环境并按上游说明检查依赖。请按自己的口播要求确认删留，忽略上游示例里的特定人名、口头习惯和路径。FCPXML 是剪辑交换文件，后续还需在剪辑软件中确认时间线。

## 音效和素材

使用 `procedural-audio` 时阅读本地 `references/setup.md` 并按需安装包及音源。`python -m pip install -r requirements-optional.txt` 还会装浏览器测试等可选包。音效下载依赖站点可用性，逐条核对署名与可用范围。混音也可以只使用自己的音频和 FFmpeg。

## 开源范围

本仓库原创文件使用 [MIT](../LICENSE)。外部技能按各自项目的许可及说明使用，安装不会改变其许可。口播工具保留其 [AGPL-3.0](https://github.com/lcbuaaliu/ai-jian-koubo/blob/e223b91ed82446182e52dc2806ee69d8bcab0485/LICENSE)。Remotion 的运行库由 npm 安装，使用范围见 [Remotion 官方许可](https://www.remotion.dev/license)。参考片、棚拍人像、字体、音色库和下载素材由创作者自行准备。
