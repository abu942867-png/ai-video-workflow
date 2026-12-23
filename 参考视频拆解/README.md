# 参考视频拆解目录（Stage 0）

本目录用于存放你自己的对标参考视频与逐镜拆解结果（为控制分享包体积并尊重版权，原始参考视频不包含在分享包中）。

## 怎么使用

1. 把你想学习拆解的对标视频（`.mp4`）放到本目录下（例如 `参考视频拆解/你的参考片.mp4`）。
2. 运行 Stage 0 视听拆解脚本（生成切点、镜头缩略图、声学能量曲线和结构化拆解稿）：
   ```bash
   python .agents/skills/hubo-hybrid-video/scripts/ref_breakdown.py "参考视频拆解/你的参考片.mp4"
   ```
3. 重建参考片总索引与本地「动效浏览器」的原片跳转关联：
   ```bash
   python .agents/skills/hubo-hybrid-video/scripts/reference_index.py --all
   python .agents/skills/hubo-hybrid-video/scripts/sync_global_docs.py
   ```

详细拆解方法见：[01_参考视频视听拆解指南_Stage0.md](../00_全局制作规范与Skill库/02_前期拆解与粗剪对齐/01_参考视频视听拆解指南_Stage0.md)
