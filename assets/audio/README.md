# 广播配乐与击打声

`frontend/src/audioPlaylist.ts` 对应各个播放阶段。主题曲随游戏分发 MP3 版本。想在本机替换某个提示位，放 `<cue>-custom.m4a` / `.mp3` 到 `frontend/public/assets/audio/` 即可（该槽位被 `.gitignore` 排除，不会提交）。

| 阶段 | 文件 | 来源 |
| --- | --- | --- |
| 主菜单 | [before-we-roll-out.mp3](../../frontend/public/assets/audio/before-we-roll-out.mp3) | 《上场之前》 · Before We Roll Out，使用 OpenAI Sound 创作的纯器乐。112 BPM，56 小节，循环 120 秒 |
| 广播大厅 | soul-theme.mp3 | 由 `compose_score.py` 合成的 D 小调管弦主题，110 BPM，87 秒 |
| 出战机库 | hangar.m4a | 原创合成（100 BPM，机械感琶音与圆润低音） |
| 单人选车、登场和自检 | pick-bgm.mp3（备用 pick-theme.mp3） | 用户提供的曲目 |
| 独立倒计时素材 | countdown.m4a | 原创合成（独立五秒渐强，滚奏与低音鼓） |
| 局内开场 | match-bgm.mp3（备用 match-theme.mp3、summoning-glory.mp3） | 用户提供的曲目 |
| 胜利动画 | victory.m4a | 原创合成（126 BPM，铜管式合成音与庆祝旋律） |
| 赛后数据 | results-theme.mp3 | 用户提供的曲目 |
| MVP | mvp-theme.mp3 | 用户提供的曲目 |
| 对局高光 | highlight-theme.mp3 | 用户提供的曲目 |

《上场之前》从实验室里调车的节奏写到全队登场。金属轻敲和合成器拨弦先给出短句，电吉他接过旋律，约 1 分 09 秒时弦乐和鼓一起展开。尾奏的低音延续到第一拍，母带为 48 kHz 双声道，综合响度 −18 LUFS。发行版直接使用已剪辑的 MP3，下面的合成脚本不会覆盖它。

玩家首页只加载这首曲子。浏览器限制自动播放时，首次点按或按键后开始。切机、查看档案、打开设置和多人联机弹窗时保持进度，页面隐藏时暂停，离开首页时淡出。「游戏设置 → 声音 → 音乐音量」单独控制配乐，右上角的声音开关控制音乐和音效。

单人游戏在首页提前加载项目的三分钟准备曲 `pick-bgm.mp3`，进入选车才开始播放。原文件长 282.864 秒，播完循环。更换阵容、加载、登场与自检共用同一个播放进度。裁判倒计时开始时，准备曲在 0.2 秒内淡出，按裁判时钟逐秒播放 `match/start-countdown.mp3`（截自用户提供的 `match-bgm.mp3` 前五秒，女声“五、四、三、二、一”），同时降低五声短音音量。倒计时归零时，单独播放一次 `match/match-start.wav`（同一用户原轨 5.00 至 6.77 秒的「比赛开始」，末尾 0.30 秒淡出），并压低开赛长音。两段播报走音效通道，排查时先检查声音开关和音效音量。局内使用 `match-bgm.mp3` 从 6.77 秒开始的片段。

广播大厅主题由 `compose_score.py` 合成。弦乐、铜管与合唱为带限锯齿波失谐合奏（合唱经元音共振峰滤波），钢琴为加法合成，钟琴为 FM 合成，鼓与打击乐为物理近似模型，再经合成厅堂混响、母带均衡与限幅，统一到 −18 LUFS、−1.5 dBTP。音符、滤波与混响尾音越过结尾时回绕到开头，循环处无缝。同一母带另出 192 kbps MP3 孪生文件，供不解码 AAC 的浏览器使用。机库、倒计时与胜利仍由 `compose_broadcast.py` 合成（self-check 保留为生成源）。生成源需要 NumPy 与 SciPy，以及 macOS 的 afconvert 或 ffmpeg 编码 AAC、ffmpeg（或项目环境中的 imageio-ffmpeg）编码 MP3，正常启动应用无需这些音频生成依赖。

```bash
python3 assets/audio/compose_score.py
python3 assets/audio/compose_broadcast.py
bun run test:audio
bun run build
```

音频资源随前端构建复制到 `frontend/dist/assets/audio/`。播放器在解码后测量每首曲子的门限 RMS 响度（400 ms 分块，剔除静音与弱段），把所有提示位（赛前、局内、赛后数据、MVP 与高光）统一到同一目标电平（约 −10 dBFS），没有任何提示位再额外加高。因此用户替换的 `-custom` 曲目即使母带更响或更轻，也会被自动压回同一分贝。提示位切换使用约 1.4 秒的交叉淡入淡出，旧曲在新曲解码完成前继续播放，不会出现静音空档。击打音效仍使用Web Audio实时合成、空间声像、房间混响和限幅；低中频钢板模态与低频冲击替代原来尖短的高频敲击。`audibleEvents` 仅对音频去重，保留比赛原始事件与视觉效果。
