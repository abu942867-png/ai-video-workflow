# 参与改进

欢迎提出能复现的问题或提交镜头示例。一个修改集中解决一个问题。复现时请用示例或可公开素材，去掉个人路径、原片、转录、密钥和助手对话。

## 修改规范

执行文档位于 `.agents/skills/`。优先改这里，再从根目录同步阅读版。动效页面模板在 `hubo-hybrid-video/templates/motion-viewer/`。发布前检查个人参考片、使用记录和第三方技能没有混入提交。

```bash
python .agents/skills/hubo-hybrid-video/scripts/sync_global_docs.py
python check_env.py
```

## 验证脚本

按改动范围选择检查。需要先完成[基础环境安装](docs/setup.md)。动效深度检查会解码两种格式的预览。额外传 `--browser-executable` 并安装 Playwright 时，会在独立的无头软件解码环境下测试页面交互。

```bash
python -m unittest discover -s .agents/skills/hubo-hybrid-video/scripts
python -m unittest discover -s .agents/skills/hubo-video-reviewer/scripts
node --test .agents/skills/hubo-hybrid-video/scripts/word_match.test.mjs .agents/skills/hubo-hybrid-video/scripts/render_incremental.test.mjs
python .agents/skills/hubo-hybrid-video/scripts/motion_library.py check --deep
```

新镜头请按[扩库步骤](.agents/skills/hubo-hybrid-video/references/motion-library.md)登记用途、适用条件、依赖、帧数和预览，并说明换成哪种题材会失效。请在干净副本中生成要提交的索引。GitHub Pages 使用 `gh-pages` 分支根目录，只发布动效浏览器的静态文件。
