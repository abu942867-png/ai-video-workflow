# 安装与排错

先按你的目标选环境。**只看动效直接[在线打开](https://abu942867-png.github.io/ai-video-workflow/)**，或把完整 ZIP 解压后双击 `00_全局制作规范与Skill库/06_动效浏览器/index.html`。

| 想做的事 | 需要准备 |
| --- | --- |
| 离线查词帧 | Node.js ≥ 20 和带词级时间的 JSON |
| 从源码重渲染两个示例 | Node.js、npm、浏览器，首次下载依赖要联网 |
| 拆参考片、选镜、审片或运行完整自检 | Python ≥ 3.11（推荐 3.12）、Node.js ≥ 20、npm、FFmpeg 和 FFprobe、核心 Python 包 |
| AI 协助剪辑 | 能读写项目、运行命令的助手。审片另需能实际观看或听审的工具或人员 |
| 云转录、声音合成或专项特效 | 查[扩展表](extensions.md)，用到哪一组就装哪一组 |

## 1　下载到电脑

[下载 ZIP](https://github.com/abu942867-png/ai-video-workflow/archive/refs/heads/main.zip) 并完整解压。Windows 建议用较短的路径，例如 `D:\video`。打开同时包含 `README.md`、`check_env.py` 和隐藏目录 `.agents` 的文件夹。也可以用 Git 获取。

```bash
git clone https://github.com/abu942867-png/ai-video-workflow.git
cd ai-video-workflow
```

## 2　安装基础工具

已有环境可先跳到下一步。Windows PowerShell 可按缺项运行下面的命令，每行只安装一个工具。也可从 [Python](https://www.python.org/downloads/)、[Node.js](https://nodejs.org/) 和 [FFmpeg](https://ffmpeg.org/download.html) 官网选择安装方式。装完重开终端。

```powershell
winget install --id Python.Python.3.12 -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Gyan.FFmpeg -e
```

macOS 使用 Homebrew 时可执行 `brew install python@3.12 node ffmpeg`。Linux 请按发行版安装 Python 及 venv 模块、Node.js、npm 与 FFmpeg，确认版本达标。此版实测系统为 Windows，其他系统的字体、浏览器路径、Shell 命令需按本机调整。

## 3　创建项目独立的 Python 环境

**Windows PowerShell** 在工作区根目录运行。直接使用虚拟环境里的解释器，后续文档中的 `python` 也可替换为 `.\.venv\Scripts\python.exe`。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe check_env.py
```

**macOS / Linux** 可用下面的命令，必要时把 `python3` 换成 `python3.12`。

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python check_env.py
```

报告中 `OK` 表示当前检查通过，`MISS` 表示缺项，`OPT` 可以跳过。首次只有 3 个技能、0 段自备参考是正常情况。`check_env.py --json` 的 `ready_for_core` 汇总基础工具、依赖、核心技能和文档检查。`--skip-docs` 仅供定位环境问题，跳过文档和预览文件校验。

## 4　确认能实际运行

按[三个练习](../examples/README.md)先查一次词帧，再渲染示例。根目录没有 npm 项目，`npm ci` 应在 `examples/first-video` 下执行。制作正片时在当期工程中单独安装项目所用的 Remotion 依赖。可选技能安装与 npm 安装相互独立。

## 常见问题

| 现象 | 先做什么 |
| --- | --- |
| AI 没有加载规则 | 确认打开的是整个文件夹，明确请它先读 `AGENTS.md` 和 [制作入口](../.agents/skills/hubo-hybrid-video/SKILL.md)。仅在聊天框上传 README 无法让它操作你的磁盘 |
| 自检找不到 FFmpeg 或 FFprobe | 分别运行 `ffmpeg -version`、`ffprobe -version`，把这两个可执行文件的目录加入 PATH，重开终端 |
| 已经装包仍然报缺失 | 用运行自检的同一个 Python 执行 `-m pip install -r requirements.txt`。确认终端位于仓库根目录 |
| 动效页面打开却没画面 | 确认已完整解压，`media` 与 `index.html` 同级。先点播放，再试“兼容播放”。预览没有声音属于正常现象 |
| 下载浏览器很慢 | 在[渲染命令](../examples/README.md)后传 `--browser-executable` 指向本机 Chrome |
| 修改示例后提示旧预览不匹配 | 通过 `--out out/second` 输出到新目录，保留旧预览以便对比 |
| 缺少 33 个扩展 | 它们按需安装。先运行 `python install_skills.py --list` 确认，再看[分组命令](extensions.md) |
| 文档和镜像不同步 | 修改的是 `.agents/skills/` 源文档时，运行 `python .agents/skills/hubo-hybrid-video/scripts/sync_global_docs.py` 后重查。下载就报缺图时先检查解压完整性 |
| 查不到原片，或字幕对不齐 | 公开版不带对标原片。按[参考片说明](../参考视频拆解/README.md)导入自己的素材。粗剪变动后重新生成对应词表，核对帧率和时间单位 |
