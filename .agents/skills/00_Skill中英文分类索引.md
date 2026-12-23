# Agent Skills 中英文分类速查索引（共 36 个）

> 公开包内置制作、审片、偏好复盘 3 个技能。口播 1 个、音频 3 个、特效与动画 15 个、Remotion 14 个为[按需安装的第三方扩展](../../docs/extensions.md)。[锁文件](../../skills-lock.json)记录后两组，前两组的来源和版本见 [安装脚本](../../install_skills.py)。

---

## 一、核心视频生产与独立质检主力（最常用 · 4 个）

| 英文目录名 | 中文名称与定位 | 核心用途 |
| :--- | :--- | :--- |
| `hubo-hybrid-video` | 横屏全流程 v3.2 | 前五秒、[动效试播与取用](./hubo-hybrid-video/references/motion-library.md)、[原生帧拆解](./hubo-hybrid-video/references/reference-breakdown.md)、分幕制作与增量交付 |
| `hubo-video-reviewer` | 独立盲审 v3.2 | 按区块动态检查，动作逐帧对照，跨片重复与有意回访判断，按缺陷区间复查 |
| `ai-jian-koubo` | **口播与播客 AI 粗剪审片** | 原始口播素材转录、去重粗剪、删留核对与本地剪辑偏好维护 |
| `preference-distiller` | **偏好复盘与知识库沉淀闭环** | 将改片正负反馈、审美红线、已验证做法与创作观点四分流沉淀至本项目 Skill 与可选本地 Obsidian / 个人知识库 |

---

## 二、Stage 5 音效三连链套件（3 个：先找素材 → 必要时合成 → 最后混音）

| 英文目录名 | 中文名称与定位 | 核心用途 |
| :--- | :--- | :--- |
| `sfx-sources` | **Step 1 · 多源免费音效与 CC0 配乐检索下载** | 从 Pixabay、Freesound、Mixkit、Kenney 检索并并发下载真实 Foley 拟音与 CC0 配乐（UI 音效直起 Kenney） |
| `procedural-audio` | **Step 2 · Python 离线程序化作曲与合成音效** | 图库缺精准同步点过渡音时，离线合成 Riser、Whoosh、Impact、Sub Drop 与定制氛围（48kHz/24-bit WAV） |
| `audio-mixing` | **Step 3 · FFmpeg 广播级多轨混音与响度定标** | 人声 EQ/压缩、配乐侧链压低（Ducking）、`alimiter:level=0` 与两遍线性 `loudnorm`（-16 LUFS / <=-1.2 dBTP） |

---

## 三、动画运动法则与商业模板（2 个）

| 英文目录名 | 中文名称与定位 | 核心用途 |
| :--- | :--- | :--- |
| `disney-animation-rule-skill` | **迪士尼 12 项动画法则工程规范** | 解决代码动效生硬/机械/发飘问题（挤压拉伸、预备动作、缓入缓出、跟随重叠） |
| `brand-launch-video-star` | **品牌与产品发布会短片制作** | 15–30 秒高冲击力英文/SaaS 产品宣传片与网站动效视频 |

---

## 四、创意视觉特效与独立动效插件（13 个）

| 英文目录名 | 中文名称与定位 | 核心用途 |
| :--- | :--- | :--- |
| `fisheye-motion` | **屏摄鱼眼畸变与高亮聚焦标注** | 桶形鱼眼 + 扫描线摩尔纹 + 暗角 + 推镜聚焦 + 黄色标注块滑入 |
| `colorize` | **黑白变彩色旋焦上色特效** | 单彩渐变 + 动感模糊 + 丁达尔旋焦上色转场（支持照片/实况图/视频） |
| `claude-typer` | **Claude 提示词打字机动画** | 把提示词文本渲染成 Claude 风格打字动画视频 |
| `wechat-2d-render` | **微信 2D 聊天消息动效视频** | Remotion 渲染微信对话框聊天互动动画 |
| `remotion-3d-ticker` | **Remotion 3D 无限照片滚动墙** | 多列视差 3D 垂直无限滚动相册/瀑布流 |
| `remotion-candlestick` | **Remotion 金融 K 线图动画** | 深色交易终端风格动态金融蜡烛图/股票走势动画 |
| `ruler-progress-render` | **尺子刻度进度条动效** | 导出精致尺子刻度滚动进度条动画 |
| `threejs-earth-render` | **Three.js 三维地球航线飞线** | 3D 地球仪航线飞线动画导出 MP4/GIF/PNG 序列 |
| `3d-chladni-render` | **3D 克拉尼声波粒子动画** | 声音驱动沙粒/宇宙网状克拉尼图形可视化视频 |
| `light-spotlight-render` | **聚光灯摆动扫字发光动画** | 可配置文字与灯光的摇摆聚光灯揭示 HTML 动画 |
| `perspective-illusion` | **日系视错觉长焦 3D 循环动画** | 平面线稿通过长焦推拉展开成深透视 3D 空间循环 |
| `printed-curtain-render` | **图文织入线帘/幕布物理模拟** | p5.js 将图片和文字织入可交互飘动线帘布料 |
| `procedural-fish-render` | **程序化游鱼动效渲染** | Remotion 渲染程序化水墨/几何游鱼动画视频 |

---

## 五、Remotion 官方核心引擎套件（14 个）

| 英文目录名 | 中文名称与定位 | 核心用途 |
| :--- | :--- | :--- |
| `remotion-best-practices` | **Remotion 最佳实践总路由** | 自动分发路由至下方各 Remotion 官方子技能 |
| `remotion-create` | **新建 Remotion 工程** | 初始化 Remotion 项目与合成结构 |
| `remotion-markup` | **Remotion 画面与动效编写规范** | 组件布局、动画曲线、视觉特效最佳实践 |
| `remotion-captions` | **Remotion 字幕转录与动效** | 字幕解析、样式显示与逐词动画 |
| `remotion-render` | **Remotion 渲染与导出** | 导出视频 MP4、静帧 PNG（如封面）或 OpenTimelineIO 时间轴 |
| `remotion-studio` | **Remotion Studio 预览** | 启动与配置 Remotion Studio 实时调试预览 |
| `remotion-interactivity` | **Remotion Studio 图层可编辑规范** | 组织代码使图层、时间与样式可在 Studio 可视化微调 |
| `remotion-elements` | **Remotion Elements 组件库** | 安装和复用官方标题、背景、图表、字幕现成组件 |
| `remotion-maps` | **Remotion 地图动画** | 地图缩放、轨迹路线与地理科普动画 |
| `remotion-multimedia` | **Remotion 多媒体处理（Mediabunny）** | 读取音视频时长与元数据等浏览器端媒体操作 |
| `remotion-docs` | **Remotion 官方文档检索** | 查阅 Remotion API 与最新文档 |
| `remotion-upgrade` | **Remotion 版本升级** | 升级 Remotion 及配套依赖包 |
| `remotion-saas` | **Remotion SaaS 应用开发** | 构建基于云端/Player 的在线视频渲染应用 |
| `remotion-license` | **Remotion 许可证说明** | 商业授权条款与 FAQ 查询 |
