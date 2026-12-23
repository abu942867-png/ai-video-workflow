# 横屏科普视频 AI 制作工作流

把一段口播做成观众看得懂的横屏视频。你提供选题、原声和素材，让能读写本地文件的 AI 助手按阶段做粗剪、对齐字幕、写 Remotion 动效、组织审片，再做混音、封面和发布文案。

**[在线试播 31 个动效](https://abu942867-png.github.io/ai-video-workflow/)　·　[工作流全图](#工作流全图)　·　[下载完整 ZIP](https://github.com/abu942867-png/ai-video-workflow/archive/refs/heads/main.zip)　·　[安装与排错](docs/setup.md)　·　[第一期怎么做](docs/first-video.md)**

## 一句话，试两种拍法

> 一排 16 个像素，只传 3 组记录，另一端怎么还原？

[![左侧为同色像素折叠成计数，右侧为读头把计数印上纸带。点击进入同步对照。](docs/compare.gif)](https://abu942867-png.github.io/ai-video-workflow/#compare/Relay/Press)

左边的 **Relay** 让观众盯着同一排像素，看它们合拢、传输、展开。右边的 **Press** 用读头数格子，把颜色和数量印到纸带上。想强调“中间到底传了什么”，我会选纸带。想让人一眼看出“还原前后完全一样”，我会选左边。

这两段都长 5.9 秒。可以[并排拖动时间轴](https://abu942867-png.github.io/ai-video-workflow/#compare/Relay/Press)，也可以[从源码重新渲染](examples/README.md)。这里演示的是连续同色像素的计数，记录条数不能直接当作文件压缩比。

## 先选一个入口

| 你的目标 | 第一步 | 会拿到什么 |
| --- | --- | --- |
| 随便看看效果 | [橙子切片](https://abu942867-png.github.io/ai-video-workflow/#item/Citrus) · [轮子为什么倒转](https://abu942867-png.github.io/ai-video-workflow/#item/Wheel) | 可暂停、逐帧看、对比和复制代码的无声示例 |
| 不会写代码，想交给 AI 剪 | 下载并完整解压，用 Codex、Claude Code、Cursor 等打开整个文件夹，发送下方口令 | 一次环境检查和一次练习，再换自己的口播 |
| 已有 Remotion 工程 | [按镜头查找和取用组件](.agents/skills/hubo-hybrid-video/references/motion-library.md) | 只复制选中示例及依赖，可先用 `--dry-run` 看改动 |
| 做自己的第一期 | [从一条口播到审片、混音与封面](docs/first-video.md) | 每步的输入、口令、验收方法和文件去向 |

不联网也能看示例。解压后双击 `00_全局制作规范与Skill库/06_动效浏览器/index.html`，保留旁边的 `media` 文件夹。网页用于试播和选镜，剪辑、素材处理与渲染在你自己的电脑上运行。

### 第一次打开，把这段话复制给 AI

```text
请读根目录里的 AGENTS.md 和 0_给AI先读_自动安装并上手.md。
先检查当前电脑，帮我配置基础环境。用 examples/words.json 做一次离线对齐，
告诉我“压缩”落在哪几帧，再带我比较 Relay 和 Press。暂时不调用云转录，
不安装可选扩展，不动我的原片。最后告诉我下一步该把口播放在哪里。
```

看到“压缩”命中 `0.80–1.30 秒`，起始帧 `24`，结束边界 `39`，就完成了第一次练习。只做这项练习有 Node.js 即可。手动操作见[可复制的命令和预期结果](examples/README.md)。

## 正式制作时，哪些环节需要你判断？

1. **锁定原声。** 可直接给一段剪好的口播和逐字时间表。只有原始素材时，先核对删留和接缝。自动转录是可选服务，已有本地逐字 JSON 就能离线换算帧号。
2. **先看片头和最难的一句。** 同一句话各做两种动作方案，缩小、静音、正常速度看一遍，再带声检查动作与重音。选好讲法后才铺开全片。
3. **交给没看过分镜的人审。** 先看画面、原声和字幕，记下具体秒数，再决定改哪里。工具能查帧数和切点，镜头是否说清楚仍要看实际播放。
4. **画面与字幕确认后再做声音。** 给人声留空间，加入拟音、配乐，导出后复听。最后按需准备 3:4、4:3、16:9 三张封面和两条标题。
5. **下次接着做。** 记录已确认的选择、待改区间、下一步。只有明确反馈才转成可复用的偏好。

### 工作流全图

从左到右看制作、独立盲审和创作者确认。红色虚线标出需要返修时退回哪一步。点击图片可查看 3200 × 4320 原图。

[![横屏科普视频 AI 工作流 v3.2，展示创意预审、样片盲审、全片盲审及返修路径](docs/workflow-v3.2.png)](https://raw.githubusercontent.com/abu942867-png/ai-video-workflow/main/docs/workflow-v3.2.png)

图中 36 个技能包括 3 个内置技能和 [33 个可选扩展](docs/extensions.md)。图中的 7 段审片标杆需[自行准备](.agents/skills/hubo-video-reviewer/anchors/ANCHOR_MANIFEST.md)。

## 包里有什么？

- [制作入口](.agents/skills/hubo-hybrid-video/SKILL.md)、[独立审片](.agents/skills/hubo-video-reviewer/SKILL.md)、[偏好复盘](.agents/skills/preference-distiller/SKILL.md) 三个内置技能。技能是给助手的分步操作说明，配套脚本负责具体计算与导出。
- [31 个动效示例源码](.agents/skills/hubo-hybrid-video/templates/gallery/)和 [按制作阶段整理的中文手册](00_全局制作规范与Skill库/README.md)。手册中举例的参考片、本人照片和过往工程需自行准备。
- [33 个可选扩展](docs/extensions.md)涵盖口播、声音、专项动效与 Remotion。按需从原仓库安装，基础练习不依赖它们。
- [参考片拆解](参考视频拆解/README.md)和[审片对照练习](.agents/skills/hubo-video-reviewer/anchors/ANCHOR_MANIFEST.md)。公开版的“查原片”和“看记录”初始为空。

## 版本与参与

当前分享版为 **v3.2.0**。本地验证环境为 Windows、Python 3.12、Node.js 24 和 FFmpeg。其他系统可参考[安装说明](docs/setup.md)。AI 助手、云端转录和第三方素材可能有各自的费用或使用条件。

遇到问题请[提交 Issue](https://github.com/abu942867-png/ai-video-workflow/issues)，附上操作系统、执行的命令、预期结果和脱敏后的报错。欢迎[贡献可复现的镜头或修复](CONTRIBUTING.md)。

原创代码、文档和示例使用 [MIT 许可](LICENSE) © 2026 abu942867-png。扩展和依赖见[第三方来源与许可](docs/extensions.md)。
