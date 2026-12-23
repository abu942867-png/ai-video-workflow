# 从零跑一个镜头

从解压后的仓库根目录运行命令。以下三个练习彼此独立，都不用 AI 账户或语音 API Key。想先看成品可[直接播放双片](https://abu942867-png.github.io/ai-video-workflow/#compare/Relay/Press)。

## 练习 1　用 6 个词检查时间轴

只需 Node.js 20 或更高版本。[words.json](words.json) 是手写的教学数据。起止时间单位是秒，帧号从 0 开始。

```bash
node .agents/skills/hubo-hybrid-video/scripts/word_align.mjs examples/words.json --proj "练习-词帧" --fps 30
node .agents/skills/hubo-hybrid-video/scripts/word_align.mjs --query "压缩" --words "练习-词帧/src/data/words.ts"
```

查词应命中一次，时间是 0.80–1.30 秒。30 fps 下为 `[24, 39)`，共 15 帧。打开 `练习-词帧/work/word_align/word_timeline_preview.md` 可查看完整时间表。`src/data/words.ts` 给工程使用。

把 JSON 复制一份，试着把“压缩”的开始时间改成 1.00 秒。换一个练习目录重新生成并查询，起始帧会变成 30。换成真实项目时，使用**最终粗剪**对应的词表。

## 练习 2　从一句话找到两个候选镜头

先按[安装说明](../docs/setup.md)配置基础环境。在 Windows 上未激活虚拟环境时，可用 `.\.venv\Scripts\python.exe` 替代 `python`。

```bash
python .agents/skills/hubo-hybrid-video/scripts/motion_library.py suggest "一排连续同色像素怎样缩成三组、传过去再还原"
```

前两个结果是 `Relay` 和 `Press`。两者都能讲清计数，分别突出同一物体的连续变化与纸带记录。想将它们并排抽帧，可接着做[审片取证练习](../.agents/skills/hubo-video-reviewer/anchors/ANCHOR_MANIFEST.md)。

## 练习 3　自己渲染两段 MP4

[独立示例工程](first-video/) 已备好入口、源码、锁文件和依赖清单。只需 Node.js、npm 和可用的 Chromium 浏览器。首次安装会联网下载 npm 包，渲染时 Remotion 可能另行下载浏览器。Windows PowerShell 若拦截 npm.ps1，请将 `npm` 改为 `npm.cmd`。

```bash
cd examples/first-video
npm ci
npm run render
```

有本机 Chrome 时可把最后一步换成下面的命令，路径改成实际安装位置。

```powershell
npm.cmd run render -- --browser-executable "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

打开 `out/motion-preview/Relay.mp4` 和 `Press.mp4`。两段都是 768×432、30 fps、177 帧、5.9 秒，无声。`npm run stills` 可以只出检查图。

改一处就能看到区别。打开 [Relay.tsx](first-video/src/gallery/Relay.tsx)，把第一组的颜色 `#FF9154` 换成 `#3F8CFF`，用 `npm run render -- --out out/blue` 把新版本存到另一目录。不同色块的数量仍应是 5、8、3。要改变动作时机，改 `beats` 中的三个帧号，同时检查结束前是否留够时间。

练习 1 的时间表和这里的硬编码拍点彼此独立。正式工程中可用 [cueForFrames](../.agents/skills/hubo-hybrid-video/references/motion-library.md) 把实际词表接到镜头上。练习完成后用 `cd ../..` 回到仓库根目录。
