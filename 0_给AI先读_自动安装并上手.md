# 第一次打开工作区

面向第一次接触本项目的创作者。先看用户要做什么，再按最小需要配置。已说明目标时直接开始。以根目录 [AGENTS.md](AGENTS.md) 为准。

1. **找对目录。** 确认当前目录有 `check_env.py`、`.agents/skills/hubo-hybrid-video/SKILL.md` 和 `examples/words.json`。缺失时先检查是否在 ZIP 外层，或只复制了可见文件。安装范围限制在当前副本。
2. **只看示例时跳过安装。** 打开 `00_全局制作规范与Skill库/06_动效浏览器/index.html`。推荐“同一句，两种拍法”，观察纸带上记录了什么。两段本来就无声。
3. **要做剪辑时检查环境。** 先探测 Python、Node.js、npm、FFmpeg、FFprobe。按 [系统安装说明](docs/setup.md) 补缺。用本项目 `.venv` 安装 `requirements.txt`，再用同一个解释器执行 `check_env.py --json`。说明缺项影响什么。`OPT` 可跳过。用户要求只跑词帧练习时只需 Node.js。
4. **在本地验一次。** 按 [练习 1](examples/README.md) 用自带 JSON 生成词表并查“压缩”。存在同名目录且含用户修改时换新目录。预期命中一次，24 帧起、39 帧止，右端不含。需要示例渲染时进入 `examples/first-video` 执行 `npm ci` 和 `npm run render`，核实两个视频能播放。自检通过和完成渲染分别报告。
5. **接入实际素材。** 按 [第一期指南](docs/first-video.md) 建主题目录。根据需要查 [可选技能表](docs/extensions.md)。如已有剪后逐字 JSON，优先本地对齐。仅有句级 SRT 时标明时间精度。云端转录会上传音频，使用前说明服务和费用来源。请使用者在本机配置密钥，勿在对话中索取或打印。
6. **开始制作。** 读 [制作入口](.agents/skills/hubo-hybrid-video/SKILL.md) 和当前阶段对应章节。已有明确任务就按任务做。否则只问一句“你想先用哪段口播或哪句话试做片头？”把输入位置、完成的步骤、生成文件和暂未验证的部分讲清楚。
